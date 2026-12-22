import type { ViewState } from '../state/store'

export interface Cell {
  lat: number
  lon: number
}

const STEP = 5
const REACH_KM = 440
const KM_PER_DEG = 111.32
const MAX_CELLS = 4

function wrap(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

function gapKm(cell: Cell, [w, s, e, n]: ViewState['bounds']): number {
  const lat = Math.max(s, Math.min(n, cell.lat))
  const lon = Math.max(w, Math.min(e, cell.lon))
  return Math.hypot((lat - cell.lat) * KM_PER_DEG, (lon - cell.lon) * KM_PER_DEG * Math.cos((cell.lat * Math.PI) / 180))
}

export function cellsFor(view: Pick<ViewState, 'center' | 'bounds'>): Cell[] {
  const [w, s, e, n] = view.bounds
  const snap = (v: number) => Math.round(v / STEP) * STEP
  const found: { cell: Cell; far: number }[] = []
  for (let lat = snap(s); lat <= snap(n); lat += STEP)
    for (let lon = snap(w); lon <= snap(e); lon += STEP) {
      const cell = { lat, lon }
      if (gapKm(cell, view.bounds) > REACH_KM) continue
      found.push({ cell: { lat: lat || 0, lon: wrap(lon) || 0 }, far: Math.hypot(lat - view.center[1], lon - view.center[0]) })
    }
  return found
    .sort((a, b) => a.far - b.far)
    .slice(0, MAX_CELLS)
    .map((f) => f.cell)
}
