import type { Ship } from './ships'

const MOVING_KN = 0.5
const UNDER_WAY_KN = 2

export function speedOf(s: Ship): number | undefined {
  return s.speed ?? undefined
}

export function courseOf(s: Ship): number | undefined {
  return s.course ?? s.heading ?? undefined
}

export function isMadeFast(s: Ship): boolean {
  return s.status === 1 || s.status === 5
}

export function isMoving(s: Ship): boolean {
  return (speedOf(s) ?? 0) > (isMadeFast(s) ? UNDER_WAY_KN : MOVING_KN)
}

export function shipTraits(s: Ship) {
  return { known: courseOf(s) === undefined ? 0 : 1, moving: isMoving(s) ? 1 : 0 }
}
