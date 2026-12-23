import { clockAt, dateAt, type Zone } from '../lib/time.ts'

const HOUR = 3600_000
const TOLD = [6, 12, 24]

export function whenAt(time: number, now: number, zone: Zone): string {
  const day = (t: number) => dateAt(t, zone).split(',')[0]
  if (day(time) === day(now)) return clockAt(time, zone)
  if (day(time) === day(now + 24 * HOUR)) return `Tomorrow ${clockAt(time, zone)}`
  return dateAt(time, zone)
}

export function hoursAhead(start: number, points: number, now: number): number[] {
  return TOLD.filter((hour) => hour < points && start + hour * HOUR >= now)
}
