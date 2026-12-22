import { niceName } from '../lib/format.ts'
import { plainPlace } from '../lib/place.ts'
import { nearestTown } from '../map/towns.ts'

export function isTsunamiRisk(quake: { tsunami?: string }): boolean {
  if (!quake.tsunami) return false
  return /tsunami possible/i.test(quake.tsunami) || (/berpotensi tsunami/i.test(quake.tsunami) && !/tidak/i.test(quake.tsunami))
}

export function reportPlace(r: { city?: string; lon: number; lat: number }): string {
  return r.city ? niceName(plainPlace(r.city)) : `the ${nearestTown([r.lon, r.lat]).name} area`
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
