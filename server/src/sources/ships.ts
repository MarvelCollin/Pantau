import { UpstreamError, fetchJson, round } from '../lib/http.js'

export interface Ship {
  mmsi: number
  name?: string
  lat: number
  lon: number
  speed: number | null
  course: number | null
  heading: number | null
  sog?: number
  cog?: number
  status?: number
  shipType?: number
  destination?: string
  callsign?: string
  fixAt: number
  time: number
}

export interface VesselFeature {
  geometry?: { coordinates?: unknown[] } | null
  properties?: Record<string, unknown> | null
}

type Box = readonly [south: number, west: number, north: number, east: number]

export const SHIP_KEEP_MS = 30 * 60_000
export const SHIP_POLICY = { ttl: 120, swr: 360, sie: SHIP_KEEP_MS / 1000 }
export const FREE_AREA = 100

export const PORT_WATERS: readonly Box[] = [
  [-8.5, 111, -5.5, 115.5],
  [-0.5, 102.5, 2, 105.5],
  [-7, 105, -4.5, 109],
  [-7.5, 109, -5.5, 111],
  [3, 98, 5, 100],
  [2, 100, 3.5, 102.5],
  [-4, 104, -1.5, 107],
  [-9.5, 115.5, -7.5, 117],
  [-2, 116, 1, 118.5],
  [-6.5, 118, -3, 120.5],
  [-5, 113.5, -2.5, 115.5],
  [-1, 108, 1, 110],
  [0.5, 124, 2, 126],
  [-4.5, 127, -3, 129],
  [-1.5, 130.5, 0, 132],
]

const SOURCE = 'openwaters.io'
const ENDPOINT = 'https://ais.openwaters.io/v1/vessels'
const OPEN_SUPPLIERS = new Set(['station', 'udp', 'mmsi'])
const MAX_SHIPS = 6000
const SPEED_UNKNOWN = 102.3
const STATUS_UNKNOWN = 15

function inRange(value: unknown, min: number, below: number): number | null {
  return typeof value === 'number' && value >= min && value < below ? value : null
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() || undefined : undefined
}

function isOpen(supplier: unknown): boolean {
  return typeof supplier === 'string' && OPEN_SUPPLIERS.has(supplier.split(':')[0] ?? '')
}

export function toShip(feature: VesselFeature, now: number): Ship | null {
  const p = feature.properties
  if (!p || !isOpen(p.source)) return null
  const mmsi = p.mmsi
  if (typeof mmsi !== 'number' || !Number.isInteger(mmsi) || mmsi <= 0) return null
  const lon = inRange(feature.geometry?.coordinates?.[0], -180, 180.0001)
  const lat = inRange(feature.geometry?.coordinates?.[1], -90, 90.0001)
  if (lat === null || lon === null || (lat === 0 && lon === 0)) return null
  const seen = Date.parse(String(p.seen))
  if (!Number.isFinite(seen) || now - seen > SHIP_KEEP_MS) return null
  const fixAt = Math.min(seen, now)
  const speed = inRange(p.sog, 0, SPEED_UNKNOWN)
  const course = inRange(p.cog, 0, 360)
  return {
    mmsi,
    name: text(p.name),
    lat: round(lat, 5),
    lon: round(lon, 5),
    speed,
    course,
    heading: inRange(p.heading, 0, 360),
    sog: speed ?? undefined,
    cog: course ?? undefined,
    status: inRange(p.nav_status, 0, STATUS_UNKNOWN) ?? undefined,
    shipType: inRange(p.type, 1, 256) ?? undefined,
    destination: text(p.destination),
    callsign: text(p.callsign),
    fixAt,
    time: fixAt,
  }
}

export function toFleet(features: VesselFeature[], now: number): Ship[] {
  const fleet = new Map<number, Ship>()
  for (const feature of features) {
    const ship = toShip(feature, now)
    if (ship && ship.fixAt >= (fleet.get(ship.mmsi)?.fixAt ?? 0)) fleet.set(ship.mmsi, ship)
  }
  return [...fleet.values()].sort((a, b) => b.fixAt - a.fixAt).slice(0, MAX_SHIPS)
}

export function shipsUrl(): string {
  const boxes = PORT_WATERS.map((box) => `bbox=${box.join(',')}`).join('&')
  return `${ENDPOINT}?${boxes}&max_age=${SHIP_KEEP_MS / 60_000}m&kind=vessel`
}

export async function loadShips(token = process.env.OPEN_WATERS_TOKEN): Promise<Ship[]> {
  const data = await fetchJson<{ features?: VesselFeature[] }>(SOURCE, shipsUrl(), {
    timeoutMs: 15_000,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  })
  if (!data?.features?.length) throw new UpstreamError(SOURCE, 502)
  return toFleet(data.features, Date.now())
}
