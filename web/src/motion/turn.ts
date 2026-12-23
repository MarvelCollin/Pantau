import { travel } from './path.ts'

export interface Leg {
  east: number
  north: number
  seconds: number
  speed: number
  fromCourse: number
  bend: number
}

const FASTEST_TURN = 4.5
const SLOWEST_TURN = 0.15
const SMALLEST_BEND = 2
const LONGEST_LEG_S = 90
const LARGEST_MISS = 0.35
const SHARES = [1, 0.8, 0.6, 0.4, 0.2]

export function turnAtEnd({ east, north, seconds, speed, fromCourse, bend }: Leg): number {
  if (seconds > LONGEST_LEG_S || Math.abs(bend) < Math.max(SMALLEST_BEND, SLOWEST_TURN * seconds)) return 0
  let best = 0
  let smallestMiss = LARGEST_MISS * speed * seconds
  const consider = (first: number, second: number, firstSeconds: number, atEnd: number) => {
    const a = travel({ speed, course: fromCourse, turn: first, push: 0 }, firstSeconds, firstSeconds)
    const b = travel({ speed, course: a.course, turn: second, push: 0 }, seconds - firstSeconds, seconds)
    const miss = Math.hypot(a.east + b.east - east, a.north + b.north - north)
    if (miss >= smallestMiss) return
    smallestMiss = miss
    best = atEnd
  }
  for (const whole of [bend, bend - 360 * Math.sign(bend)])
    for (const share of SHARES) {
      const turning = seconds * share
      const rate = whole / turning
      if (Math.abs(rate) > FASTEST_TURN) continue
      consider(0, rate, seconds - turning, rate)
      if (share < 1) consider(rate, 0, turning, 0)
    }
  return best
}
