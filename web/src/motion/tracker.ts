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
}

export interface Pose {
  lon: number
  lat: number
  height: number
  course: number
  age: number
  shownFor: number
}

interface Track {
  fix: Fix
  shownFrom: number
  course: number
  shiftEast: number
  shiftNorth: number
  shiftUp: number
  shiftCourse: number
  blendFrom: number
  blendMs: number
}

const EARTH_M_PER_DEG = 111_320
const RAD = Math.PI / 180
const MIN_BLEND_MS = 1500
const MAX_BLEND_MS = 15_000
const PEAK_SLOPE = 1.5
const MAX_SLOWDOWN = 0.7
const HEIGHT_BLEND_MS = 4000
const CLIMB = { coastMs: 30_000, easeMs: 30_000 }

export interface TrackerOptions {
  coastMs: number
  easeMs: number
  snapM: number
}

function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

export function turnBetween(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

function eastMetres(fromLon: number, toLon: number, lat: number): number {
  return wrapLon(toLon - fromLon) * EARTH_M_PER_DEG * Math.cos(lat * RAD)
}

function offset(lon: number, lat: number, east: number, north: number): [number, number] {
  return [wrapLon(lon + east / (EARTH_M_PER_DEG * Math.cos(lat * RAD))), lat + north / EARTH_M_PER_DEG]
}

function remaining(progress: number): number {
  const p = Math.max(0, Math.min(1, progress))
  return 1 - p * p * (3 - 2 * p)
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

  private project(fix: Fix, course: number, now: number): [number, number] {
    if (!fix.moving || fix.course === undefined) return [fix.lon, fix.lat]
    const metres = fix.speed * coastSeconds(now - fix.at, this.options)
    return offset(fix.lon, fix.lat, metres * Math.sin(course * RAD), metres * Math.cos(course * RAD))
  }

  private heightOf(fix: Fix, now: number): number {
    return Math.max(0, (fix.height ?? 0) + (fix.climb ?? 0) * coastSeconds(now - fix.at, CLIMB))
  }

  private poseOf(track: Track, now: number): Pose {
    const [lon, lat] = this.project(track.fix, track.course, now)
    const left = track.blendMs > 0 ? remaining((now - track.blendFrom) / track.blendMs) : 0
    const rising = track.blendMs > 0 ? remaining((now - track.blendFrom) / Math.max(HEIGHT_BLEND_MS, track.blendMs)) : 0
    const [x, y] = left > 0 ? offset(lon, lat, track.shiftEast * left, track.shiftNorth * left) : [lon, lat]
    return {
      lon: x,
      lat: y,
      height: Math.max(0, this.heightOf(track.fix, now) + track.shiftUp * rising),
      course: (track.course + track.shiftCourse * left + 360) % 360,
      age: Math.max(0, now - track.fix.at),
      shownFor: now - track.shownFrom,
    }
  }

  private blendFor(fix: Fix, course: number, east: number, north: number): number {
    if (!fix.moving || fix.speed <= 0) return MIN_BLEND_MS
    const ahead = east * Math.sin(course * RAD) + north * Math.cos(course * RAD)
    const needed = (PEAK_SLOPE * Math.max(0, ahead)) / (fix.speed * MAX_SLOWDOWN)
    return Math.max(MIN_BLEND_MS, needed * 1000)
  }

  update(fixes: Fix[], now: number, unseenM = 0) {
    const present = new Set<string>()
    for (const fix of fixes) {
      present.add(fix.id)
      const previous = this.tracks.get(fix.id)
      if (previous && fix.at <= previous.fix.at) continue
      const course = fix.course ?? previous?.course ?? 0
      const next: Track = { fix, shownFrom: now, course, shiftEast: 0, shiftNorth: 0, shiftUp: 0, shiftCourse: 0, blendFrom: now, blendMs: 0 }
      if (previous) {
        const shown = this.poseOf(previous, now)
        const [lon, lat] = this.project(fix, course, now)
        const east = eastMetres(lon, shown.lon, lat)
        const north = (shown.lat - lat) * EARTH_M_PER_DEG
        const blend = this.blendFor(fix, course, east, north)
        const gap = Math.hypot(east, north)
        if (gap <= unseenM || (gap <= this.options.snapM && blend <= MAX_BLEND_MS)) {
          next.shiftEast = east
          next.shiftNorth = north
          next.shiftUp = shown.height - this.heightOf(fix, now)
          next.shiftCourse = turnBetween(course, shown.course)
          next.blendMs = Math.min(MAX_BLEND_MS, blend)
          next.shownFrom = previous.shownFrom
        }
      }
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
