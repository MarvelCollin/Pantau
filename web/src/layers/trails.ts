import { bearing, distanceKm, unwrap, type LonLat } from '../lib/geo.ts'

export interface TrailPoint {
  t: number
  lon: number
  lat: number
}

const KEEP_MS = 90 * 60_000
const MAX_POINTS = 360
const MAX_TURN = 100
const MIN_CHECK_KM = 1

function turn(a: number, b: number): number {
  return Math.abs(((b - a + 540) % 360) - 180)
}

export class TrailBook {
  private readonly trails = new Map<string, TrailPoint[]>()
  private swept = 0

  record(items: { id: string; lon: number; lat: number; t: number; course?: number | null }[], now: number) {
    for (const item of items) {
      const list = this.trails.get(item.id) ?? []
      const last = list[list.length - 1]
      if (last && (item.t <= last.t || (last.lon === item.lon && last.lat === item.lat))) continue
      if (last && item.course !== undefined && item.course !== null) {
        const from: LonLat = [last.lon, last.lat]
        const to: LonLat = [item.lon, item.lat]
        if (distanceKm(from, to) > MIN_CHECK_KM && turn(bearing(from, to), item.course) > MAX_TURN) list.length = 0
      }
      list.push({ t: item.t, lon: item.lon, lat: item.lat })
      while (list.length > MAX_POINTS || (list.length > 0 && list[0].t < now - KEEP_MS)) list.shift()
      this.trails.set(item.id, list)
    }
    if (now - this.swept < 60_000) return
    this.swept = now
    for (const [id, list] of this.trails) if (!list.length || list[list.length - 1].t < now - KEEP_MS) this.trails.delete(id)
  }

  get(id: string): TrailPoint[] {
    return this.trails.get(id) ?? []
  }

  get size(): number {
    return this.trails.size
  }
}

export function trailLine(points: TrailPoint[], head?: LonLat, sinceMs?: number): LonLat[] {
  const kept = sinceMs === undefined ? points : points.filter((p) => p.t >= sinceMs)
  const coords = kept.map((p): LonLat => [p.lon, p.lat])
  if (head) coords.push(head)
  return unwrap(coords)
}
