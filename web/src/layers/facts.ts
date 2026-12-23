import { bearing, compass } from '../lib/geo.ts'
import { niceName } from '../lib/format.ts'
import { plainPlace } from '../lib/place.ts'
import { nearestTown } from '../map/towns.ts'

export function isTsunamiRisk(quake: { tsunami?: string; tsunamiRisk?: boolean }, officialDown = false): boolean {
  const { tsunami = '', tsunamiRisk } = quake
  if (tsunamiRisk !== undefined) return tsunamiRisk
  if (/raised by USGS/i.test(tsunami)) return officialDown
  return /tsunami/i.test(tsunami) && !/\b(tidak|berakhir|no)\b/i.test(tsunami)
}

const NEAR_TOWN_KM = 20

export function reportPlace(r: { city?: string; lon: number; lat: number }): string {
  if (r.city) return `in ${niceName(plainPlace(r.city))}`
  const { name, km, lon, lat } = nearestTown([r.lon, r.lat])
  return km < NEAR_TOWN_KM ? `near ${name}` : `${Math.round(km)} km ${compass(bearing([lon, lat], [r.lon, r.lat]))} of ${name}`
}

export function hotspotKey(h: readonly [number, number, unknown, unknown, number, ...unknown[]]): string {
  return `${h[0]},${h[1]},${h[4]}`
}

const distress: Record<string, string> = {
  general: 'The crew reports an emergency',
  minfuel: 'The crew reports low fuel',
  nordo: 'The radio has failed',
  unlawful: 'The crew signals unlawful interference',
  downed: 'The aircraft is reported down',
}

const squawks: Record<string, string> = { '7700': 'general', '7600': 'nordo', '7500': 'unlawful' }

export function distressOf(flight: { emergency?: string; squawk?: string }): string | undefined {
  return distress[flight.emergency ?? ''] ?? distress[squawks[flight.squawk ?? ''] ?? '']
}
