import type { LonLat } from '../lib/geo'

export interface Crowd<T> {
  center: LonLat
  members: T[]
  zoom: number
}

export interface Placed {
  id: string
  at: LonLat
}

export const CROWD_ZOOM = 9.5
const REACH_PX = 34
const LEAST = 6
const STEP_IN = 1.6
const FRAME_PX = 260
const DEEPEST_ZOOM = 11
const WORLD_PX = 512

function degreesPerPixel(zoom: number): number {
  return 360 / (WORLD_PX * 2 ** zoom)
}

function openingZoom(members: Placed[], from: number): number {
  const lons = members.map((m) => m.at[0])
  const lats = members.map((m) => m.at[1])
  const span = Math.max(Math.max(...lons) - Math.min(...lons), Math.max(...lats) - Math.min(...lats), 0.01)
  const zoom = Math.log2((FRAME_PX * 360) / (WORLD_PX * span))
  return Math.min(DEEPEST_ZOOM, Math.max(from + STEP_IN, zoom))
}

export function gather<T extends Placed>(items: T[], zoom: number): { crowds: Crowd<T>[]; alone: T[] } {
  if (zoom >= CROWD_ZOOM) return { crowds: [], alone: items }
  const reach = REACH_PX * degreesPerPixel(Math.floor(zoom * 2) / 2)
  const groups: { seed: LonLat; members: T[] }[] = []
  for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
    const home = groups.find(({ seed }) => Math.hypot(seed[0] - item.at[0], seed[1] - item.at[1]) <= reach)
    if (home) home.members.push(item)
    else groups.push({ seed: item.at, members: [item] })
  }
  const crowds: Crowd<T>[] = []
  const alone: T[] = []
  for (const { members } of groups) {
    if (members.length < LEAST) alone.push(...members)
    else {
      const mean = (axis: 0 | 1) => members.reduce((sum, m) => sum + m.at[axis], 0) / members.length
      crowds.push({ center: [mean(0), mean(1)], members, zoom: openingZoom(members, zoom) })
    }
  }
  return { crowds, alone }
}
