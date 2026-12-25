import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pace } from './pace.ts'

function page(wanted: number) {
  const waiting: ((now: number) => void)[] = []
  const pace = new Pace((run) => waiting.push(run))
  let now = 1000
  let pushedAt = -Infinity
  let since = 0
  return {
    pace,
    run(ms: number, gapOf: (sincePush: number) => number) {
      let pushes = 0
      let busiest = 0
      for (const end = now + ms; now < end; ) {
        now += gapOf(since++)
        busiest = Math.max(busiest, waiting.length)
        for (const step of waiting.splice(0)) step(now)
        if (now - pushedAt < wanted || pace.left(now) > 0) continue
        pace.pushed(now)
        pushedAt = now
        since = 0
        pushes++
      }
      return { pushes, busiest }
    },
  }
}

test('a page that keeps up never rests, at any rhythm', () => {
  for (const gap of [8.3, 16.7]) for (const wanted of [24, 50, 90, 200]) {
    const { pace, run } = page(wanted)
    run(10_000, () => gap)
    assert.equal(pace.rest, 0, `${gap} ${wanted}`)
  }
})

test('one slow frame now and then earns no rest', () => {
  const { pace, run } = page(24)
  let i = 0
  run(20_000, () => (i++ % 60 === 0 ? 90 : 16.7))
  assert.equal(pace.rest, 0)
})

test('one frame loop runs, however often the data is pushed', () => {
  assert.equal(page(24).run(5000, () => 16.7).busiest, 1)
})

test('a page slowed evenly by its pushes rests between them', () => {
  const { run } = page(24)
  const slowed = (since: number) => (since < 5 ? 70 : 25)
  run(5000, slowed)
  const { pushes } = run(10_000, slowed)
  assert.ok(pushes >= 12 && pushes <= 15, String(pushes))
})

test('a page slowed by one long stall for each push rests too', () => {
  const { pace, run } = page(24)
  run(5000, (since) => (since === 0 ? 130 : 18))
  assert.equal(pace.rest, 700)
})

test('the rest ends once the page keeps up again', () => {
  const { pace, run } = page(24)
  run(5000, () => 60)
  assert.equal(pace.rest, 700)
  run(8000, () => 16.7)
  assert.equal(pace.rest, 0)
})

test('a tab that slept is not taken for a slow page', () => {
  const { pace, run } = page(24)
  run(2000, () => 16.7)
  run(5000, () => 5000)
  assert.equal(pace.rest, 0)
})

test('a rest is never longer than the caller allows', () => {
  const { pace, run } = page(24)
  run(5000, () => 60)
  pace.pushed(90_000)
  assert.equal(pace.left(90_000), 700)
  assert.equal(pace.left(90_000, 150), 150)
  assert.equal(pace.left(90_000, 0), 0)
})
