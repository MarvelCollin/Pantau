import type { Loaded } from '../lib/cache.js'
import { UpstreamError } from '../lib/http.js'
import { memoryStore, withLastGood, type GoodStore } from '../lib/lastGood.js'
import { volcanoSnapshot } from '../snapshots/volcanoes.js'
import { magmaPage, type MagmaMarker } from './magma.js'

export interface Volcano {
  code: string
  name: string
  regency: string
  province: string
  elevationM: number
  lat: number
  lon: number
  level: 1 | 2 | 3 | 4
  vona: boolean
  erupting: boolean
  notice?: string
}

export const VOLCANO_POLICY = { ttl: 1800, swr: 3600, sie: 86400 }

const MIN_VOLCANOES = 60
const BOX = { south: -11.5, north: 6.5, west: 94.5, east: 141.5 }
const PATIENCE_MS = 8000
const RETRY_SEC = 30

const store: GoodStore<Volcano[]> = memoryStore(volcanoSnapshot)

export function toVolcanoes(markers: MagmaMarker[]): Volcano[] {
  return markers
    .map((m) => ({
      code: m.ga_code,
      name: m.ga_nama_gapi,
      regency: m.ga_kab_gapi,
      province: m.ga_prov_gapi.replace(/ dan /g, ' and '),
      elevationM: m.ga_elev_gapi,
      lat: m.ga_lat_gapi,
      lon: m.ga_lon_gapi,
      level: m.ga_status as Volcano['level'],
      vona: m.has_vona,
      erupting: m.erupt_icon,
      notice: m.noticenumber,
    }))
    .sort((a, b) => b.level - a.level)
}

export function areVolcanoesValid(items: Volcano[]): boolean {
  if (new Set(items.map((v) => v.code)).size < MIN_VOLCANOES) return false
  return items.every(
    (v) => [1, 2, 3, 4].includes(v.level) && v.lat >= BOX.south && v.lat <= BOX.north && v.lon >= BOX.west && v.lon <= BOX.east && Boolean(v.name),
  )
}

export function loadVolcanoes(): Promise<Loaded<Volcano[]>> {
  return withLastGood(
    async () => {
      const { page, fetchedAt } = await magmaPage()
      if (!page.markers) throw new UpstreamError('MAGMA', 502)
      return { fetchedAt, items: toVolcanoes(page.markers) }
    },
    { source: 'MAGMA', store, isValid: areVolcanoesValid, patienceMs: PATIENCE_MS, retryInSec: RETRY_SEC },
  )
}
