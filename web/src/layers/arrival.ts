import { distanceKm, type LonLat } from '../lib/geo.ts'
import { isIndonesia } from '../lib/place.ts'
import { zoneAt, type Zone } from '../lib/time.ts'

export interface Leg {
  from: LonLat
  to: LonLat
}

export interface FlightState {
  at: LonLat
  altFt: number | null
  ground: boolean
  speedKt?: number
  vertFpm?: number
}

export type Phase = 'ground' | 'climbing' | 'cruising' | 'descending' | 'flying'

const CRUISE_KT: Record<string, number> = { heavy: 480, jet: 445, prop: 270, light: 140, heli: 130, dot: 420 }
const APPROACH_MIN = 10
const FINAL_KM_PER_MIN = 15
const HIGH_FT = 24_000
const LEVEL_FT = 25_000
const DESCENT_KT = 300
const CLIMB_KM = 450
const DESCENT_KM = 450
const TOUCHDOWN_FT = 1000
const TOUCHDOWN_KM = 12
const NEAR_KM = 200

export function phaseOf(state: FlightState, leg?: Leg): Phase {
  if (state.ground) return 'ground'
  const climb = state.vertFpm ?? 0
  const alt = state.altFt ?? 30_000
  const high = alt >= HIGH_FT && !!leg
  if (climb > 400 && !(high && distanceKm(state.at, leg.from) > CLIMB_KM)) return 'climbing'
  if (climb < -400 && !(high && distanceKm(state.at, leg.to) > DESCENT_KM)) return 'descending'
  if (!leg) return typeof state.vertFpm === 'number' ? 'cruising' : 'flying'
  if (alt >= 15_000) return 'cruising'
  const total = distanceKm(leg.from, leg.to)
  if (alt > total * 45) return 'cruising'
  return distanceKm(state.at, leg.from) < distanceKm(state.at, leg.to) ? 'climbing' : 'descending'
}

export function progressOf(state: FlightState, leg: Leg): { total: number; left: number; share: number } {
  const total = distanceKm(leg.from, leg.to)
  const left = Math.min(distanceKm(state.at, leg.to), total)
  return { total, left, share: total > 0 ? 1 - left / total : 1 }
}

export function minutesLeft(state: FlightState, leg: Leg, shape: string): number | undefined {
  if (state.ground || !state.speedKt || state.speedKt < 60) return undefined
  const { left } = progressOf(state, leg)
  const phase = phaseOf(state, leg)
  const landing = phase === 'descending' && left < NEAR_KM
  if (landing && left < TOUCHDOWN_KM && state.altFt !== null && state.altFt < TOUCHDOWN_FT) return 0
  const level = phase === 'cruising' && (state.altFt ?? 0) >= LEVEL_FT
  const knots = landing ? Math.min(state.speedKt, DESCENT_KT) : level ? state.speedKt : Math.max(state.speedKt, CRUISE_KT[shape] ?? CRUISE_KT.jet)
  const minutes = (left / (knots * 1.852)) * 60 + (landing ? Math.min(4, left / FINAL_KM_PER_MIN) : APPROACH_MIN)
  return minutes < 20 * 60 ? Math.max(1, Math.round(minutes)) : undefined
}

export function arrivalZone(airport: { country: string; lon: number; lat: number }, elsewhere: Zone): Zone {
  return isIndonesia(airport.country) ? zoneAt(airport.lon, airport.lat) : elsewhere
}

export function smoothArrival(previous: number | undefined, next: number): number {
  if (previous === undefined || Math.abs(next - previous) > 20 * 60_000) return next
  return previous + (next - previous) * 0.25
}

export function durationText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${m} min` : `${h} h`
}
