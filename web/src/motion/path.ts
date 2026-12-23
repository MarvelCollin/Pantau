export interface Motion {
  speed: number
  course: number
  turn: number
  push: number
}

export interface Step {
  east: number
  north: number
  course: number
}

const RAD = Math.PI / 180
const TAXI_SPEED = 7

function runLength(speed: number, push: number, seconds: number): number {
  if (push >= 0) return speed * seconds + (push * seconds * seconds) / 2
  const slowest = Math.min(speed, TAXI_SPEED)
  const braking = Math.min(seconds, (slowest - speed) / push)
  return speed * braking + (push * braking * braking) / 2 + slowest * (seconds - braking)
}

export function travel({ speed, course, turn, push }: Motion, seconds: number, arcSeconds: number): Step {
  const arc = turn === 0 ? 0 : Math.min(seconds, arcSeconds)
  const straight = push === 0 ? speed * (seconds - arc) : runLength(speed, push, seconds)
  const heading = course + turn * arc
  let east = straight * Math.sin(heading * RAD)
  let north = straight * Math.cos(heading * RAD)
  if (arc > 0) {
    const radius = speed / (turn * RAD)
    east += radius * (Math.cos(course * RAD) - Math.cos(heading * RAD))
    north += radius * (Math.sin(heading * RAD) - Math.sin(course * RAD))
  }
  return { east, north, course: heading }
}
