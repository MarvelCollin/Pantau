import { bearing, compass, distanceKm, type LonLat } from '../lib/geo.ts'

export interface NearFire {
  km: number
  side: string
  time: number
}

export function nearestFire(spot: LonLat, hotspots: { at: LonLat; time: number }[]): NearFire | undefined {
  let best: NearFire | undefined
  for (const { at, time } of hotspots) {
    const km = distanceKm(spot, at)
    if (!best || km < best.km) best = { km, side: compass(bearing(spot, at)), time }
  }
  return best
}

const PASS_KM = 40

export function smokePassing(spot: LonLat, plumes: { regency: string; path: LonLat[] }[], fromHour: number): { from: string; hour: number } | undefined {
  let best: { from: string; hour: number } | undefined
  for (const { regency, path } of plumes)
    for (let hour = Math.max(0, Math.floor(fromHour)); hour < path.length; hour++) {
      if (distanceKm(spot, path[hour]) > PASS_KM) continue
      if (!best || hour < best.hour) best = { from: regency, hour }
      break
    }
  return best
}
