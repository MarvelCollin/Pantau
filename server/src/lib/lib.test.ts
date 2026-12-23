import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { mock, test } from 'node:test'
import { cacheControl, createCache, isLastKnownGood, Loaded, type CacheEntry } from './cache.js'
import { UpstreamError, withRetry } from './http.js'
import { memoryStore, withLastGood } from './lastGood.js'
import { Lru } from './lru.js'
import { patientRequest } from './patientHttp.js'
import { createLimiter, QueueFullError } from './queue.js'
import { sleep } from './time.js'

const policy = { ttl: 10, swr: 10, sie: 1000 }

test('lru drops the entry that was used longest ago', () => {
  const lru = new Lru<string, number>(2)
  lru.set('a', 1)
  lru.set('b', 2)
  lru.get('a')
  lru.set('c', 3)
  assert.deepEqual([lru.has('a'), lru.has('b'), lru.has('c'), lru.size], [true, false, true, 2])
})

test('a cache hit keeps an old entry alive while others are evicted', async () => {
  const cache = createCache(3)
  let volcanoLoads = 0
  const volcanoes = () => cache('volcanoes', policy, async () => ++volcanoLoads)
  await volcanoes()
  for (let i = 0; i < 20; i++) {
    await cache(`photo:${i}`, policy, async () => i)
    await volcanoes()
  }
  assert.equal(volcanoLoads, 1)
})

test('a failed refresh serves the last copy with its original time and marks it stale', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const cache = createCache(5)
    let loads = 0
    const load = async () => {
      loads++
      if (loads > 1) throw new UpstreamError('x', 502)
      return 'good'
    }
    const first = await cache('k', policy, load)
    assert.equal(isLastKnownGood(first), false)
    mock.timers.setTime(1_000_000 + 60_000)
    const second = await cache('k', policy, load)
    assert.deepEqual([second.entry.value, second.entry.fetchedAt, second.status, isLastKnownGood(second)], ['good', 1_000_000, 'ERROR-STALE', true])
    await cache('k', policy, load)
    assert.equal(loads, 2)
    mock.timers.setTime(1_000_000 + 90_000)
    await cache('k', policy, load)
    assert.equal(loads, 3)
    mock.timers.setTime(1_000_000 + 2_000_000)
    await assert.rejects(cache('k', policy, load))
  } finally {
    mock.timers.reset()
  }
})

test('a loader can report its own time, staleness and missing sources and ask for an early retry', async () => {
  const cache = createCache(5)
  const result = await cache('k', policy, async () => new Loaded([1], { fetchedAt: 5, stale: true, missing: ['Java'], retryInSec: 2 }))
  assert.deepEqual([result.entry.value, result.entry.fetchedAt, result.entry.missing, isLastKnownGood(result)], [[1], 5, ['Java'], true])
  assert.match(cacheControl(policy, result), /s-maxage=2,/)
})

test('a complete entry is served while it refreshes, an incomplete one waits for the new answer', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const cache = createCache(5)
    let n = 0
    const complete = () => cache('complete', policy, async () => ++n)
    let m = 0
    const partial = () => cache('partial', policy, async () => new Loaded(++m, { missing: m === 1 ? ['Java'] : [], retryInSec: m === 1 ? 2 : undefined }))
    await complete()
    await partial()
    mock.timers.setTime(1_000_000 + 11_000)
    assert.deepEqual([(await complete()).entry.value, (await partial()).entry.value], [1, 2])
  } finally {
    mock.timers.reset()
  }
})

test('a freed slot goes to the waiting job, never to a newcomer, and urgent jobs go first', async () => {
  const limited = createLimiter(2)
  let active = 0
  let peak = 0
  const order: string[] = []
  const job = (name: string) => async () => {
    active++
    peak = Math.max(peak, active)
    order.push(name)
    await sleep(2)
    active--
  }
  const jobs = [limited(job('a')), limited(job('b')), limited(job('c')), limited(job('d')), limited(job('urgent'), { urgent: true })]
  const newcomers = jobs.map((j, i) => j.then(() => limited(job(`new${i}`))))
  await Promise.all(newcomers)
  assert.equal(peak, 2)
  assert.deepEqual(order.slice(0, 5), ['a', 'b', 'urgent', 'c', 'd'])
})

test('a rejected job frees its slot', async () => {
  const limited = createLimiter(1)
  await assert.rejects(limited(async () => Promise.reject(new Error('no'))))
  assert.equal(await limited(async () => 7), 7)
})

function clock() {
  let t = 0
  return {
    now: () => t,
    spend: (ms: number) => {
      t += ms
    },
    pause: async (ms: number) => {
      t += ms
    },
  }
}

test('one retry on a 5xx, inside the time budget', async () => {
  const c = clock()
  const left: number[] = []
  const value = await withRetry(
    async (ms) => {
      left.push(ms)
      c.spend(300)
      if (left.length === 1) throw new UpstreamError('x', 503)
      return 'ok'
    },
    { budgetMs: 5000, now: c.now, pause: c.pause, random: () => 0.5 },
  )
  assert.equal(value, 'ok')
  assert.deepEqual(left, [5000, 4300])
})

test('no retry on a 4xx, after two failures, or when the budget is spent', async () => {
  for (const [status, spend, expected] of [
    [404, 0, 1],
    [429, 0, 1],
    [502, 0, 2],
    [504, 4500, 1],
  ]) {
    const c = clock()
    let runs = 0
    await assert.rejects(
      withRetry(
        async () => {
          runs++
          c.spend(spend)
          throw new UpstreamError('x', status)
        },
        { budgetMs: 5000, now: c.now, pause: c.pause },
      ),
    )
    assert.equal(runs, expected, `status ${status}`)
  }
})

const goodOptions = (store = memoryStore<number[]>()) => ({
  source: 'x',
  store,
  isValid: (items: number[]) => items.length > 2,
  patienceMs: 30,
  retryInSec: 5,
})

test('a valid load is stored and served fresh', async () => {
  const options = goodOptions()
  const loaded = await withLastGood(async () => ({ fetchedAt: 9, items: [1, 2, 3] }), options)
  assert.deepEqual(loaded.meta, { fetchedAt: 9 })
  assert.deepEqual(await options.store.read(), { fetchedAt: 9, items: [1, 2, 3] })
})

test('failed, invalid and slow loads fall back to the stored copy with its own time', async () => {
  const old = { fetchedAt: 4, items: [7, 8, 9] }
  const loads = [
    async () => Promise.reject(new Error('down')),
    async () => ({ fetchedAt: 9, items: [1] }),
    async () => {
      await sleep(80)
      return { fetchedAt: 9, items: [1, 2, 3] }
    },
  ]
  for (const load of loads) {
    const options = goodOptions(memoryStore(old))
    const loaded = await withLastGood(load, options)
    assert.deepEqual([loaded.value, loaded.meta], [old.items, { fetchedAt: 4, stale: true, retryInSec: 5 }])
  }
})

test('a slow load still updates the store after the answer was sent', async () => {
  const options = goodOptions(memoryStore({ fetchedAt: 4, items: [7, 8, 9] }))
  await withLastGood(async () => {
    await sleep(50)
    return { fetchedAt: 9, items: [1, 2, 3] }
  }, options)
  await sleep(60)
  assert.equal((await options.store.read())?.fetchedAt, 9)
})

test('without any copy the failure is passed on', async () => {
  await assert.rejects(withLastGood(async () => Promise.reject(new Error('down')), goodOptions()), /down/)
})

test('patient requests carry body and cookies and give up at the total limit', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/slow') return
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => res.writeHead(200, { 'set-cookie': ['a=1; path=/', 'b=2'] }).end(`${req.method} ${body}`))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  try {
    const res = await patientRequest('x', `${base}/`, { method: 'POST', body: 'k=v', connectMs: 1000, totalMs: 2000 })
    assert.deepEqual(res, { status: 200, text: 'POST k=v', cookie: 'a=1; b=2' })
    await assert.rejects(patientRequest('x', `${base}/slow`, { connectMs: 1000, totalMs: 60 }), (e) => e instanceof UpstreamError && e.status === 504)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('a dead source without a copy is asked once, then rests, and longer when it says so', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    for (const [retryAfterSec, restMs] of [
      [undefined, 5_000],
      [60, 60_000],
      [82_143, 120_000],
    ] as const) {
      const cache = createCache(5)
      let loads = 0
      const ask = () =>
        cache('k', policy, async () => {
          loads++
          throw new UpstreamError('x', 429, retryAfterSec)
        })
      const start = Date.now()
      await assert.rejects(ask(), UpstreamError)
      await assert.rejects(ask(), UpstreamError)
      mock.timers.setTime(start + restMs - 1)
      await assert.rejects(ask(), UpstreamError)
      assert.equal(loads, 1)
      mock.timers.setTime(start + restMs)
      await assert.rejects(ask(), UpstreamError)
      assert.equal(loads, 2)
    }
  } finally {
    mock.timers.reset()
  }
})

test('a copy that is already old gets only the time it has left at the edge', () => {
  mock.timers.enable({ apis: ['Date'], now: 10_000_000 })
  try {
    const quakes = { ttl: 120, swr: 240, sie: 3600 }
    const seconds = (header: string, name: string) => Number(new RegExp(`${name}=(\\d+)`).exec(header)?.[1])
    for (const [age, status] of [
      [0, 'MISS'],
      [90, 'HIT'],
      [200, 'STALE'],
      [359, 'STALE'],
    ] as const) {
      const loadedAt = Date.now() - age * 1000
      const entry: CacheEntry<number> = { value: 1, fetchedAt: loadedAt, loadedAt, stale: false, missing: [] }
      const header = cacheControl(quakes, { entry, status })
      const oldest = age + seconds(header, 's-maxage') + seconds(header, 'stale-while-revalidate')
      assert.ok(oldest <= 360, `${status} at ${age}: ${oldest}`)
    }
  } finally {
    mock.timers.reset()
  }
})

test('a job that waits too long leaves the queue and does not take a slot', async () => {
  const limited = createLimiter(1)
  let ran = false
  const busy = limited(() => sleep(40))
  await assert.rejects(
    limited(
      async () => {
        ran = true
      },
      { maxWaitMs: 5 },
    ),
    QueueFullError,
  )
  await busy
  assert.equal(await limited(async () => 7), 7)
  assert.equal(ran, false)
})
