import { create } from 'zustand'

export type TrackId = 'weather' | 'smoke'

export interface Track {
  label: string
  times: number[]
  rest: number
  smooth: boolean
  stepsPerSecond: number
  credit: string
}

interface Timeline {
  tracks: Partial<Record<TrackId, Track>>
  positions: Partial<Record<TrackId, number>>
  active: TrackId | null
  playing: boolean
  height: number
  troubles: Partial<Record<TrackId, string>>
  waiting: Partial<Record<TrackId, boolean>>
  stalled: boolean
  setTrack: (id: TrackId, track: Track | null) => void
  choose: (id: TrackId) => void
  seek: (id: TrackId, position: number | undefined) => void
  play: (id: TrackId) => void
  pause: () => void
}

export const gates: Partial<Record<TrackId, (index: number) => boolean>> = {}

export const useTimeline = create<Timeline>((set, get) => ({
  tracks: {},
  positions: {},
  active: null,
  playing: false,
  height: 0,
  troubles: {},
  waiting: {},
  stalled: false,
  setTrack: (id, track) => {
    const { tracks, positions, active, playing } = get()
    const next = { ...tracks }
    if (track) next[id] = track
    else delete next[id]
    if (track) {
      const before = tracks[id]
      const held = positions[id]
      const moved = before && held !== undefined && !track.smooth ? track.times.indexOf(before.times[Math.round(held)]) : -1
      set({ positions: before && held !== undefined && !track.smooth ? { ...positions, [id]: moved >= 0 ? moved : 0 } : positions, tracks: next, active: active && tracks[id] ? active : id, playing: tracks[id] ? playing : false })
      return
    }
    const left = (Object.keys(next) as TrackId[])[0] ?? null
    set({ tracks: next, positions: { ...positions, [id]: undefined }, active: active === id ? left : active, playing: active === id ? false : playing })
  },
  choose: (active) => set({ active, playing: false }),
  seek: (id, position) => set({ positions: { ...get().positions, [id]: position } }),
  play: (id) => set({ active: id, playing: true }),
  pause: () => set({ playing: false }),
}))

export function positionOf(track: Track, position: number | undefined): number {
  return Math.max(0, Math.min(track.times.length - 1, position ?? track.rest))
}

export function timeOf(track: Track, position: number): number {
  const i = Math.min(track.times.length - 1, Math.floor(position))
  const next = track.times[Math.min(track.times.length - 1, i + 1)]
  return track.times[i] + (next - track.times[i]) * (position - i)
}

export function advance(track: Track, position: number, seconds: number): number {
  return Math.min(track.times.length - 1, position + seconds * track.stepsPerSecond)
}

export function offsetLabel(minutes: number): string {
  const size = Math.abs(minutes)
  if (size < 8) return 'now'
  const text = size < 60 ? `${Math.round(size)} min` : `${Math.round(size / 60)} h`
  return minutes < 0 ? `${text} ago` : `in ${text}`
}
