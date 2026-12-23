import { waitUntil } from '@vercel/functions'
import { Loaded } from './cache.js'
import { UpstreamError } from './http.js'
import { settledWithin } from './time.js'

export interface GoodCopy<T> {
  fetchedAt: number
  items: T
}

export interface GoodStore<T> {
  read(): Promise<GoodCopy<T> | undefined>
  write(copy: GoodCopy<T>): Promise<void>
}

export function memoryStore<T>(bundled?: GoodCopy<T>): GoodStore<T> {
  let copy = bundled
  return {
    read: async () => copy,
    write: async (next) => {
      copy = next
    },
  }
}

export interface LastGoodOptions<T> {
  source: string
  store: GoodStore<T>
  isValid: (items: T) => boolean
  patienceMs: number
  retryInSec: number
  maxAgeMs?: number
}

export async function withLastGood<T>(load: () => Promise<GoodCopy<T>>, options: LastGoodOptions<T>): Promise<Loaded<T>> {
  const { source, store, isValid, patienceMs, retryInSec, maxAgeMs = Infinity } = options

  const refresh = async () => {
    const fresh = await load()
    if (!isValid(fresh.items)) throw new UpstreamError(source, 502)
    await store.write(fresh).catch((error: unknown) => {
      console.warn(JSON.stringify({ event: 'last_good_write_failed', source, message: String(error) }))
    })
    return new Loaded(fresh.items, { fetchedAt: fresh.fetchedAt })
  }

  const job = refresh()
  job.catch(() => undefined)
  const copy = await store.read().catch(() => undefined)
  if (!copy || !isValid(copy.items) || Date.now() - copy.fetchedAt > maxAgeMs) return job

  const lastKnown = new Loaded(copy.items, { fetchedAt: copy.fetchedAt, stale: true, retryInSec })
  if (!(await settledWithin(job, patienceMs))) {
    waitUntil(job.catch(() => undefined))
    return lastKnown
  }
  return job.catch((error: unknown) => {
    console.warn(JSON.stringify({ event: 'last_good_served', source, fetchedAt: copy.fetchedAt, message: String(error) }))
    return lastKnown
  })
}
