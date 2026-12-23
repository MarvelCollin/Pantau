import { waitUntil } from '@vercel/functions'
import { UpstreamError } from './http.js'
import { Lru } from './lru.js'

export interface CachePolicy {
  ttl: number
  swr: number
  sie: number
  browser?: number
}

export interface LoadedMeta {
  fetchedAt?: number
  stale?: boolean
  missing?: string[]
  retryInSec?: number
}

export class Loaded<T> {
  constructor(
    readonly value: T,
    readonly meta: LoadedMeta = {},
  ) {}
}

export interface CacheEntry<T> {
  value: T
  fetchedAt: number
  loadedAt: number
  stale: boolean
  missing: string[]
  retryInSec?: number
  failedAt?: number
}

export type CacheStatus = 'HIT' | 'STALE' | 'MISS' | 'ERROR-STALE'

export interface CacheResult<T> {
  entry: CacheEntry<T>
  status: CacheStatus
}

export type Loader<T> = () => Promise<T | Loaded<T>>
export type Cache = <T>(key: string, policy: CachePolicy, load: Loader<T>) => Promise<CacheResult<T>>

const FAILURE_REST_MS = 20_000
const EMPTY_REST_MS = 5_000
const EMPTY_REST_MAX_MS = 120_000
const DEGRADED_EDGE_SEC = 30
const DEGRADED_EDGE_SWR_SEC = 10

function toEntry<T>(result: T | Loaded<T>): CacheEntry<T> {
  const loadedAt = Date.now()
  if (!(result instanceof Loaded)) return { value: result, fetchedAt: loadedAt, loadedAt, stale: false, missing: [] }
  const { fetchedAt = loadedAt, stale = false, missing = [], retryInSec } = result.meta
  return { value: result.value, fetchedAt, loadedAt, stale, missing, retryInSec }
}

function ttlOf(policy: CachePolicy, entry: CacheEntry<unknown>): number {
  return Math.min(policy.ttl, entry.retryInSec ?? policy.ttl)
}

function emptyRestMs(error: unknown): number {
  const hinted = error instanceof UpstreamError ? (error.retryAfterSec ?? 0) * 1000 : 0
  return Math.min(EMPTY_REST_MAX_MS, Math.max(EMPTY_REST_MS, hinted))
}

export function createCache(maxEntries: number): Cache {
  const store = new Lru<string, CacheEntry<unknown>>(maxEntries)
  const failures = new Lru<string, { error: unknown; until: number }>(maxEntries)
  const inflight = new Map<string, Promise<CacheEntry<unknown>>>()

  function refresh<T>(key: string, load: Loader<T>): Promise<CacheEntry<T>> {
    const running = inflight.get(key)
    if (running) return running as Promise<CacheEntry<T>>
    const job = load()
      .then((result) => {
        const entry = toEntry(result)
        store.set(key, entry)
        return entry
      })
      .catch((error: unknown) => {
        const entry = store.get(key)
        if (entry) entry.failedAt = Date.now()
        else failures.set(key, { error, until: Date.now() + emptyRestMs(error) })
        throw error
      })
      .finally(() => inflight.delete(key))
    inflight.set(key, job)
    return job
  }

  return async <T>(key: string, policy: CachePolicy, load: Loader<T>): Promise<CacheResult<T>> => {
    const entry = store.get(key) as CacheEntry<T> | undefined
    const now = Date.now()
    if (!entry) {
      const failure = failures.get(key)
      if (failure && now < failure.until) throw failure.error
      return { entry: await refresh(key, load), status: 'MISS' }
    }

    const age = (now - entry.loadedAt) / 1000
    const ttl = ttlOf(policy, entry)
    if (age < ttl) return { entry, status: 'HIT' }

    const usable = age < policy.ttl + policy.sie
    const resting = entry.failedAt !== undefined && now - entry.failedAt < FAILURE_REST_MS
    if (resting && usable) return { entry, status: 'ERROR-STALE' }

    if (entry.retryInSec === undefined && age < ttl + policy.swr) {
      waitUntil(refresh(key, load).catch(() => undefined))
      return { entry, status: 'STALE' }
    }

    try {
      return { entry: await refresh(key, load), status: 'MISS' }
    } catch (error) {
      if (usable) return { entry, status: 'ERROR-STALE' }
      throw error
    }
  }
}

export const cached = createCache(400)

export function isLastKnownGood(result: CacheResult<unknown>): boolean {
  return result.status === 'ERROR-STALE' || result.entry.stale || result.entry.failedAt !== undefined
}

export function cacheControl(policy: CachePolicy, result: CacheResult<unknown>): string {
  const { entry, status } = result
  const ttl = ttlOf(policy, entry)
  const age = Math.floor((Date.now() - entry.loadedAt) / 1000)
  const fresh = Math.max(1, ttl - age)
  const degraded = isLastKnownGood(result) || entry.missing.length > 0
  const wanted = status === 'ERROR-STALE' ? ttl : status === 'STALE' ? 1 : fresh
  const edge = degraded ? Math.min(DEGRADED_EDGE_SEC, wanted) : wanted
  const swr = degraded ? Math.min(DEGRADED_EDGE_SWR_SEC, policy.swr) : Math.min(policy.swr, Math.max(0, ttl + policy.swr - age - edge))
  const browser = Math.min(policy.browser ?? edge, edge)
  return `public, max-age=${browser}, s-maxage=${edge}, stale-while-revalidate=${swr}, stale-if-error=${policy.sie}`
}
