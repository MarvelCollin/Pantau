import type { Loaded } from '../lib/cache.js'
import { fetchJson, UpstreamError } from '../lib/http.js'
import { memoryStore, withLastGood, type GoodStore } from '../lib/lastGood.js'

export interface OrbitElements {
  OBJECT_NAME: string
  NORAD_CAT_ID: number | string
  EPOCH: string
  [field: string]: unknown
}

export const SATELLITE_POLICY = { ttl: 6 * 3600, swr: 24 * 3600, sie: 3 * 86400 }

const GROUPS = ['stations', 'visual']
const MIN_OBJECTS = 40
const store: GoodStore<OrbitElements[]> = memoryStore()

export function mergeGroups(groups: OrbitElements[][]): OrbitElements[] {
  const byId = new Map<string, OrbitElements>()
  for (const item of groups.flat()) {
    const id = String(item.NORAD_CAT_ID)
    if (!byId.has(id) && item.OBJECT_NAME && Number.isFinite(Date.parse(`${item.EPOCH}Z`))) byId.set(id, item)
  }
  return [...byId.values()]
}

async function loadGroup(group: string): Promise<OrbitElements[]> {
  const body = await fetchJson<unknown>('CelesTrak', `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`, { timeoutMs: 40_000, retry: false })
  if (!Array.isArray(body)) throw new UpstreamError('CelesTrak', 502)
  return body as OrbitElements[]
}

export function loadSatellites(): Promise<Loaded<OrbitElements[]>> {
  return withLastGood(async () => ({ fetchedAt: Date.now(), items: mergeGroups(await Promise.all(GROUPS.map(loadGroup))) }), {
    source: 'CelesTrak',
    store,
    isValid: (items) => items.length >= MIN_OBJECTS,
    patienceMs: 5000,
    retryInSec: 120,
  })
}
