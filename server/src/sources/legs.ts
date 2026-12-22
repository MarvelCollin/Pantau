import { angleBetween, bearing, distanceKm, type Point } from '../lib/geo.js'

export interface Movement extends Point {
  ground: boolean
  track: number | null
  vertFpm?: number
}

const CLIMB_FPM = 400
const NEAR_AIRPORT_KM = 100
const NEAR_LEG_SHARE = 0.3
const TERMINAL_KM = 150
const AWAY_DEG = 110
const MIN_DETOUR_KM = 300
const DETOUR_SHARE = 0.25
const AMBIGUOUS_KM = 25

function legScore(from: Point, to: Point, plane: Movement): number | null {
  const leg = distanceKm(from, to)
  const fromStart = distanceKm(from, plane)
  const toEnd = distanceKm(plane, to)
  const detour = fromStart + toEnd - leg
  if (detour > Math.max(MIN_DETOUR_KM, DETOUR_SHARE * leg)) return null
  if (plane.ground || plane.track === null) return detour

  const near = Math.min(NEAR_AIRPORT_KM, NEAR_LEG_SHARE * leg)
  const rate = plane.vertFpm ?? 0
  if (rate > CLIMB_FPM && toEnd < near) return null
  if (rate < -CLIMB_FPM && fromStart < near) return null
  if (rate > CLIMB_FPM && fromStart < near) return detour

  const off = angleBetween(plane.track, bearing(plane, to))
  if (off > AWAY_DEG && fromStart > TERMINAL_KM && toEnd > TERMINAL_KM) return null
  return detour + leg * (1 - Math.cos((off * Math.PI) / 180))
}

function isUndecided(stops: Point[], plane: Movement): boolean {
  if (stops.length < 3) return false
  const settled = plane.ground || plane.track === null || Math.abs(plane.vertFpm ?? 0) <= CLIMB_FPM
  return settled && stops.slice(1, -1).some((stop) => distanceKm(stop, plane) < AMBIGUOUS_KM)
}

export function chooseLeg(stops: Point[], plane: Movement): number | null {
  if (isUndecided(stops, plane)) return null
  let best: number | null = null
  let bestScore = Infinity
  for (let i = 0; i < stops.length - 1; i++) {
    const score = legScore(stops[i], stops[i + 1], plane)
    if (score !== null && score < bestScore) {
      bestScore = score
      best = i
    }
  }
  return best
}
