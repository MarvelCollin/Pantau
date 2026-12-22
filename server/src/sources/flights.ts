import { waitUntil } from '@vercel/functions'
import { createCache, Loaded } from '../lib/cache.js'
import { fetchJson, round, UpstreamError } from '../lib/http.js'
import { settledWithin } from '../lib/time.js'
import { loadPicture, militaryHexes, type ReadsbAircraft } from './adsb.js'
import { REGION_MAX_AGE_MS, RegionRotation, REGIONS, type Region } from './regions.js'
import { attachRoutes, type FlightRoute } from './routes.js'

export const CELL_DEG = 5
export const flightCache = createCache(150)
export const photoCache = createCache(300)

export interface Flight {
  hex: string
  callsign?: string
  reg?: string
  type?: string
  category: string | null
  lat: number
  lon: number
  altFt: number | null
  ground: boolean
  speedKt?: number
  track: number | null
  vertFpm?: number
  squawk?: string
  emergency?: string
  military: boolean | null
  fixAt: number
  seen: number
  route?: FlightRoute
}

const MAX_POSITION_AGE_SEC = 60
const GROUND_EQUIPMENT = new Set(['C1', 'C2', 'C3', 'C4', 'C5'])
const GROUND_TYPES = new Set(['TWR', 'GND', 'GRND', 'SERV', 'EMER'])
const MILITARY_FLAG = 1

function militaryFlag(a: ReadsbAircraft, military: Set<string> | null): boolean | null {
  if (((a.dbFlags ?? 0) & MILITARY_FLAG) === MILITARY_FLAG) return true
  return military ? military.has(a.hex) : null
}

export function toFlight(a: ReadsbAircraft, sourceNow: number, military: Set<string> | null): Omit<Flight, 'seen'> | null {
  if (a.lat === undefined || a.lon === undefined) return null
  if (GROUND_EQUIPMENT.has(a.category ?? '') || GROUND_TYPES.has(a.t ?? '')) return null
  const ageSec = a.seen_pos ?? a.seen ?? 0
  if (ageSec > MAX_POSITION_AGE_SEC) return null
  const ground = a.alt_baro === 'ground'
  const alt = typeof a.alt_baro === 'number' ? a.alt_baro : (a.alt_geom ?? null)
  return {
    hex: a.hex,
    callsign: a.flight?.trim() || undefined,
    reg: a.r,
    type: a.t,
    category: a.category ?? null,
    lat: round(a.lat, 5),
    lon: round(a.lon, 5),
    altFt: ground ? 0 : alt,
    ground,
    speedKt: a.gs !== undefined ? Math.round(a.gs) : undefined,
    track: a.track ?? a.true_heading ?? null,
    vertFpm: a.baro_rate ?? a.geom_rate,
    squawk: a.squawk,
    emergency: a.emergency && a.emergency !== 'none' ? a.emergency : undefined,
    military: militaryFlag(a, military),
    fixAt: sourceNow - ageSec * 1000,
  }
}

type Fix = Omit<Flight, 'seen'>

export function mergeByFix<T extends { hex: string; fixAt: number }>(lists: T[][]): T[] {
  const merged = new Map<string, T>()
  for (const list of lists) {
    for (const f of list) {
      const known = merged.get(f.hex)
      if (!known || f.fixAt > known.fixAt) merged.set(f.hex, f)
    }
  }
  return [...merged.values()]
}

function withSeen(fixes: Fix[], at: number): Flight[] {
  return fixes.map((f) => ({ ...f, seen: Math.max(0, Math.round((at - f.fixAt) / 1000)) }))
}

async function loadFixes(lat: number, lon: number, urgent: boolean): Promise<{ items: Fix[]; fetchedAt: number }> {
  const [picture, military] = await Promise.all([loadPicture(lat, lon, urgent), militaryHexes()])
  const items = picture.aircraft.map((a) => toFlight(a, picture.sourceNow, military)).filter((f): f is Fix => f !== null)
  return { items, fetchedAt: picture.receivedAt }
}

export function snapCell(value: number): number {
  return Math.round(value / CELL_DEG) * CELL_DEG
}

const ROUTE_BUDGET_MS = 2500

export async function loadFlights(lat: number, lon: number): Promise<Loaded<Flight[]>> {
  const { items, fetchedAt } = await loadFixes(lat, lon, true)
  return new Loaded(await attachRoutes(withSeen(items, fetchedAt), ROUTE_BUDGET_MS), { fetchedAt })
}

const REGIONS_PER_REFRESH = 11
const OVERVIEW_BUDGET_MS = 8000
const FIRST_REGION_BUDGET_MS = 12_000
const INCOMPLETE_RETRY_SEC = 10
const SILENT_MS = 120_000
const rotation = new RegionRotation<Fix>(REGIONS, REGIONS_PER_REFRESH)

async function refreshRegion({ name, lat, lon }: Region) {
  try {
    rotation.succeed(name, await loadFixes(lat, lon, false), Date.now())
  } catch (error) {
    rotation.fail(name, Date.now())
    throw error
  }
}

export async function loadOverview(): Promise<Loaded<Flight[]>> {
  const jobs = rotation.take(Date.now()).map(refreshRegion)
  const all = Promise.allSettled(jobs)
  waitUntil(all)
  await settledWithin(all, OVERVIEW_BUDGET_MS)
  if (rotation.usable(Date.now()).length === 0 && jobs.length > 0) await settledWithin(Promise.any(jobs), FIRST_REGION_BUDGET_MS)

  const now = Date.now()
  const copies = rotation.usable(now)
  const fixes = mergeByFix(copies.map((c) => c.items)).filter((f) => now - f.fixAt <= REGION_MAX_AGE_MS)
  if (fixes.length === 0) throw new UpstreamError('ADS-B', 502)

  const fetchedAt = Math.max(...copies.map((c) => c.fetchedAt))
  const missing = rotation.missing(now)
  return new Loaded(await attachRoutes(withSeen(fixes, fetchedAt), ROUTE_BUDGET_MS), {
    fetchedAt,
    missing,
    stale: now - fetchedAt > SILENT_MS,
    retryInSec: missing.length > 0 ? INCOMPLETE_RETRY_SEC : undefined,
  })
}

export interface AircraftPhoto {
  src: string
  width: number
  height: number
  link: string
  photographer: string
}

interface PlanespottersResponse {
  photos?: { thumbnail_large?: { src: string; size: { width: number; height: number } }; link: string; photographer: string }[]
}

export async function loadPhoto(hex: string): Promise<AircraftPhoto | null> {
  const res = await fetchJson<PlanespottersResponse>('Planespotters', `https://api.planespotters.net/pub/photos/hex/${hex}`, {
    timeoutMs: 6000,
    headers: { 'user-agent': 'pantau/1.0 (+https://marvelcollin.com/pantau/)' },
  })
  const p = res.photos?.[0]
  if (!p?.thumbnail_large) return null
  return { src: p.thumbnail_large.src, width: p.thumbnail_large.size.width, height: p.thumbnail_large.size.height, link: p.link, photographer: p.photographer }
}
