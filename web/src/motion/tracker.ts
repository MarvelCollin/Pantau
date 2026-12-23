import { travel, type Motion } from './path.ts'
import { turnAtEnd } from './turn.ts'

export interface Fix {
  id: string
  lon: number
  lat: number
  at: number
  speed: number
  course?: number
  moving: boolean
  height?: number
  climb?: number
  grounded?: boolean
}

export interface Pose {
  lon: number
  lat: number
  height: number
  course: number
  age: number
  shownFor: number
  landed: number
  pace: number
}

interface Track {
  fix: Fix
  shownFrom: number
  motion: Motion
  height: number
  shiftEast: number
  shiftNorth: number
  driftEast: number
  driftNorth: number
  shiftUp: number
  shiftCourse: number
  shiftLanded: number
  blendFrom: number
  blendMs: number
}

const EARTH_M_PER_DEG = 111_320
const RAD = Math.PI / 180
const MIN_BLEND_MS = 1500
const GAP_BLEND_MS = 14_000
const MAX_BLEND_MS = 15_000
const PLANE_BLEND_MS = 40_000
const PEAK_SLOPE = 1.5
const MAX_SLOWDOWN = 0.4
const SIDE_SPEED = 0.4
const HEIGHT_BLEND_MS = 4000
const SPEED_SAMPLE_MS = 100
const CLIMB = { coastMs: 30_000, easeMs: 30_000 }
const ROLL = { coastMs: 15_000, easeMs: 15_000 }
const SHORTEST_LEG_S = 3
const HARDEST_PUSH = 2.5
const TOUCHDOWN_PUSH = -1.5

export interface TrackerOptions {
  coastMs: number
  easeMs: number
  snapM: number
  arcMs?: number
}

function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

export function turnBetween(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

function metresBetween(from: { lon: number; lat: number }, to: { lon: number; lat: number }): [number, number] {
  return [wrapLon(to.lon - from.lon) * EARTH_M_PER_DEG * Math.cos(from.lat * RAD), (to.lat - from.lat) * EARTH_M_PER_DEG]
}

function offset(lon: number, lat: number, east: number, north: number): [number, number] {
  return [wrapLon(lon + east / (EARTH_M_PER_DEG * Math.cos(lat * RAD))), lat + north / EARTH_M_PER_DEG]
}

function share(elapsed: number, length: number): number {
  return length > 0 ? Math.max(0, Math.min(1, elapsed / length)) : 1
}

function remaining(p: number): number {
  return 1 - p * p * (3 - 2 * p)
}

function carried(p: number): number {
  return p * (1 - p) * (1 - p)
}

export function coastSeconds(elapsedMs: number, options: Pick<TrackerOptions, 'coastMs' | 'easeMs'>): number {
  const t = Math.max(0, elapsedMs)
  if (t <= options.coastMs) return t / 1000
  const over = Math.min(t - options.coastMs, options.easeMs)
  return (options.coastMs + over - (over * over) / (2 * options.easeMs)) / 1000
}

export class Tracker {
  private readonly tracks = new Map<string, Track>()
  private readonly options: TrackerOptions

  constructor(options: TrackerOptions) {
    this.options = options
  }

  private motionOf(fix: Fix, previous?: Track): Motion {
    const course = fix.course ?? previous?.motion.course ?? 0
    const motion: Motion = { speed: fix.speed, course, turn: 0, push: 0 }
    if (!previous || fix.course === undefined || !fix.moving) return motion
    const before = previous.fix
    const seconds = (fix.at - before.at) / 1000
    if (seconds < SHORTEST_LEG_S && before.grounded === fix.grounded) return { ...motion, turn: previous.motion.turn, push: previous.motion.push }
    if (fix.grounded) {
      motion.push = before.grounded ? Math.max(-HARDEST_PUSH, Math.min(HARDEST_PUSH, (fix.speed - before.speed) / seconds)) : TOUCHDOWN_PUSH
    } else if (this.options.arcMs && before.moving && !before.grounded) {
      const [east, north] = metresBetween(before, fix)
      motion.turn = turnAtEnd({ east, north, seconds, speed: (before.speed + fix.speed) / 2, fromCourse: previous.motion.course, bend: turnBetween(previous.motion.course, course) })
    }
    return motion
  }

  private project(fix: Fix, motion: Motion, now: number): { lon: number; lat: number; course: number } {
    if (!fix.moving || fix.course === undefined) return { lon: fix.lon, lat: fix.lat, course: motion.course }
    const step = travel(motion, coastSeconds(now - fix.at, fix.grounded ? ROLL : this.options), (this.options.arcMs ?? 0) / 1000)
    const [lon, lat] = offset(fix.lon, fix.lat, step.east, step.north)
    return { lon, lat, course: step.course }
  }

  private heightOf(track: Track, now: number): number {
    return Math.max(0, track.height + (track.fix.climb ?? 0) * coastSeconds(now - track.fix.at, CLIMB))
  }

  private poseOf(track: Track, now: number): Pose {
    const at = this.project(track.fix, track.motion, now)
    const elapsed = now - track.blendFrom
    const p = share(elapsed, track.blendMs)
    const left = remaining(p)
    const rising = remaining(share(elapsed, track.blendMs && Math.max(HEIGHT_BLEND_MS, Math.min(MAX_BLEND_MS, track.blendMs))))
    const drift = (carried(p) * track.blendMs) / 1000
    const [lon, lat] = p < 1 ? offset(at.lon, at.lat, track.shiftEast * left + track.driftEast * drift, track.shiftNorth * left + track.driftNorth * drift) : [at.lon, at.lat]
    const correction = p < 1 ? (Math.hypot(track.shiftEast, track.shiftNorth) * PEAK_SLOPE * 1000) / track.blendMs + Math.hypot(track.driftEast, track.driftNorth) : 0
    return {
      lon,
      lat,
      height: Math.max(0, this.heightOf(track, now) + track.shiftUp * rising),
      course: (((at.course + track.shiftCourse * left) % 360) + 360) % 360,
      age: Math.max(0, now - track.fix.at),
      shownFor: now - track.shownFrom,
      landed: (track.fix.grounded ? 1 : 0) + track.shiftLanded * rising,
      pace: (track.fix.moving ? track.fix.speed : 0) + correction,
    }
  }

  private catchUpMs(fix: Fix, course: number, east: number, north: number): number {
    if (!fix.moving || fix.speed <= 0) return 0
    const ahead = east * Math.sin(course * RAD) + north * Math.cos(course * RAD)
    return (1000 * PEAK_SLOPE * Math.max(0, ahead)) / (fix.speed * MAX_SLOWDOWN)
  }

  private blendInto(next: Track, previous: Track, now: number, unseenM: number) {
    const { fix, motion } = next
    const shown = this.poseOf(previous, now)
    const target = this.project(fix, motion, now)
    const [east, north] = metresBetween(target, shown)
    const gap = Math.hypot(east, north)
    const longest = this.options.arcMs ? PLANE_BLEND_MS : MAX_BLEND_MS
    const catchUp = this.catchUpMs(fix, target.course, east, north)
    if (gap > unseenM && (gap > this.options.snapM || catchUp > longest)) return
    const spread = this.options.arcMs && fix.speed > 0 ? Math.min(GAP_BLEND_MS, (1000 * gap) / (fix.speed * SIDE_SPEED)) : 0
    const [shownEast, shownNorth] = metresBetween(this.poseOf(previous, now - SPEED_SAMPLE_MS), shown)
    const [ownEast, ownNorth] = metresBetween(this.project(fix, motion, now - SPEED_SAMPLE_MS), target)
    next.shiftEast = east
    next.shiftNorth = north
    next.driftEast = ((shownEast - ownEast) * 1000) / SPEED_SAMPLE_MS
    next.driftNorth = ((shownNorth - ownNorth) * 1000) / SPEED_SAMPLE_MS
    next.shiftUp = shown.height - this.heightOf(next, now)
    next.shiftCourse = turnBetween(target.course, shown.course)
    next.shiftLanded = shown.landed - (fix.grounded ? 1 : 0)
    next.blendMs = Math.min(longest, Math.max(MIN_BLEND_MS, catchUp, spread))
    next.shownFrom = previous.shownFrom
  }

  update(fixes: Fix[], now: number, unseenM = 0) {
    const present = new Set<string>()
    for (const fix of fixes) {
      present.add(fix.id)
      const previous = this.tracks.get(fix.id)
      if (previous && fix.at <= previous.fix.at) continue
      const next: Track = {
        fix,
        shownFrom: now,
        motion: this.motionOf(fix, previous),
        height: fix.height ?? (previous ? this.poseOf(previous, now).height : 0),
        shiftEast: 0,
        shiftNorth: 0,
        driftEast: 0,
        driftNorth: 0,
        shiftUp: 0,
        shiftCourse: 0,
        shiftLanded: 0,
        blendFrom: now,
        blendMs: 0,
      }
      if (previous) this.blendInto(next, previous, now, unseenM)
      this.tracks.set(fix.id, next)
    }
    for (const id of this.tracks.keys()) if (!present.has(id)) this.tracks.delete(id)
  }

  pose(id: string, now: number): Pose | undefined {
    const track = this.tracks.get(id)
    return track && this.poseOf(track, now)
  }

  get size(): number {
    return this.tracks.size
  }
}

export function metresPerPixel(lat: number, zoom: number): number {
  return (40_075_016.686 * Math.cos(lat * RAD)) / (512 * 2 ** zoom)
}

const SLOWEST_FRAME_MS = 5000

export function frameInterval(speed: number, lat: number, zoom: number, step = 0.3): number {
  if (speed <= 0) return SLOWEST_FRAME_MS
  const pixelsPerSecond = speed / metresPerPixel(lat, zoom)
  return Math.max(16, Math.min(SLOWEST_FRAME_MS, (1000 * step) / pixelsPerSecond))
}
