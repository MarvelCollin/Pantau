export const AWAY_ZOOM = 4.5
export const ENOUGH_SHARE = 0.7

const COUNTRY = { west: 91, east: 145, south: -14, north: 9 }
const LAND = { west: 95, east: 141, south: -11, north: 6 }
const COLUMNS = 12
const ROWS = 5
const FENCE = { west: 80, east: 155, south: -25, north: 25 }
const WIDE_ZOOM = 3
const FREE_ZOOM = 5
const ROOM_PER_ZOOM = 10
const ROAM_LAT = 55
const STEEPEST_LAT = 85
const RAD = Math.PI / 180
const TILE = 512

type Box = typeof COUNTRY

function inside([lon, lat]: [number, number], box: Box): boolean {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north
}

function wrapped(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

function apart(a: number, b: number): number {
  return Math.abs(wrapped(a - b))
}

function closeness(zoom: number, lat: number): number {
  return zoom - Math.log2(Math.cos(Math.min(STEEPEST_LAT, Math.abs(lat)) * RAD))
}

export function isBehindGlobe(centre: [number, number], point: [number, number], zoom: number, cameraPixels: number): boolean {
  const radius = (TILE * 2 ** closeness(zoom, centre[1])) / (2 * Math.PI)
  const [a, b] = [centre[1] * RAD, point[1] * RAD]
  const cosine = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((point[0] - centre[0]) * RAD)
  return cosine < radius / (radius + cameraPixels)
}

function fenceAt(zoom: number, roams: boolean): Box {
  if (roams) return { west: -180, east: 180, south: -ROAM_LAT, north: ROAM_LAT }
  const room = Math.max(0, zoom - WIDE_ZOOM) * ROOM_PER_ZOOM
  return { west: FENCE.west - room, east: FENCE.east + room, south: FENCE.south - room, north: FENCE.north + room }
}

export function isStrayed([lon, lat]: [number, number]): boolean {
  return !inside([wrapped(lon), lat], COUNTRY)
}

export function shareShown(shows: (at: [number, number]) => boolean): number {
  let shown = 0
  for (let column = 0; column < COLUMNS; column++)
    for (let row = 0; row < ROWS; row++) {
      const lon = LAND.west + ((column + 0.5) / COLUMNS) * (LAND.east - LAND.west)
      const lat = LAND.south + ((row + 0.5) / ROWS) * (LAND.north - LAND.south)
      if (shows([lon, lat])) shown++
    }
  return shown / (COLUMNS * ROWS)
}

export function fenced([lon, lat]: [number, number], zoom: number, roams = false): [number, number] | undefined {
  const near = closeness(zoom, lat)
  if (near >= FREE_ZOOM) return undefined
  const at: [number, number] = [wrapped(lon), lat]
  const box = fenceAt(near, roams)
  if (inside(at, box)) return undefined
  const { west, east, south, north } = box
  const side = at[0] >= west && at[0] <= east ? at[0] : apart(at[0], west) < apart(at[0], east) ? west : east
  return [side, Math.max(south, Math.min(north, lat))]
}
