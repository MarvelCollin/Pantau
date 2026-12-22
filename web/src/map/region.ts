export const AWAY_ZOOM = 4.5

const COUNTRY = { west: 91, east: 145, south: -14, north: 9 }
const FENCE = { west: 80, east: 155, south: -25, north: 25 }

function inside([lon, lat]: [number, number], box: typeof COUNTRY): boolean {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north
}

function wrapped(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

function apart(a: number, b: number): number {
  return Math.abs(wrapped(a - b))
}

export function isStrayed([lon, lat]: [number, number]): boolean {
  return !inside([wrapped(lon), lat], COUNTRY)
}

export function fenced([lon, lat]: [number, number]): [number, number] | undefined {
  const at: [number, number] = [wrapped(lon), lat]
  if (inside(at, FENCE)) return undefined
  const { west, east, south, north } = FENCE
  const side = at[0] >= west && at[0] <= east ? at[0] : apart(at[0], west) < apart(at[0], east) ? west : east
  return [side, Math.max(south, Math.min(north, lat))]
}
