import type { Context } from 'hono'
import { cached, cacheControl, isLastKnownGood, type Cache, type CachePolicy, type Loader } from './cache.js'
import { UnknownItemError, UpstreamError } from './http.js'

export interface Envelope<T> {
  fetchedAt: number
  serverNow: number
  items: T
  stale?: true
  missing?: string[]
}

export async function serve<T>(c: Context, key: string, policy: CachePolicy, load: Loader<T>, cache: Cache = cached) {
  try {
    const result = await cache(key, policy, load)
    const { entry } = result
    const stale = isLastKnownGood(result)
    c.header('Cache-Control', cacheControl(policy, result))
    c.header('X-Cache', result.status)
    c.header('ETag', `W/"${entry.loadedAt.toString(36)}-${entry.fetchedAt.toString(36)}${stale ? '-s' : ''}"`)
    const body: Envelope<T> = { fetchedAt: entry.fetchedAt, serverNow: Date.now(), items: entry.value }
    if (stale) body.stale = true
    if (entry.missing.length > 0) body.missing = entry.missing
    return c.json(body)
  } catch (error) {
    if (error instanceof UnknownItemError) {
      c.header('Cache-Control', 'public, max-age=60, s-maxage=600')
      return c.json({ error: 'not_found' }, 404)
    }
    const source = error instanceof UpstreamError ? error.source : 'unknown'
    console.error(JSON.stringify({ event: 'upstream_failed', key, source, message: String(error) }))
    c.header('Cache-Control', 'public, max-age=5, s-maxage=15')
    return c.json({ error: 'upstream_unavailable', source }, 502)
  }
}
