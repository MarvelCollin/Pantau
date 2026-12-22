export type SmokeCell = [lat: number, lon: number, windSpeed: number, windFrom: number, ...pm25: number[]]

export interface HazeGrid {
  west: number
  south: number
  east: number
  north: number
  columns: number
  rows: number
  cells: (SmokeCell | undefined)[]
}

export function pmAt(cell: SmokeCell, hours: number, stepHours: number): number {
  const steps = cell.length - 4
  if (steps <= 0) return 0
  const x = Math.max(0, Math.min(hours / stepHours, steps - 1))
  const i = Math.floor(x)
  const a = cell[4 + i] as number
  const b = cell[4 + Math.min(i + 1, steps - 1)] as number
  if (a < 0 && b < 0) return 0
  if (a < 0) return b
  if (b < 0) return a
  return a + (b - a) * (x - i)
}

export function gridOf(cells: SmokeCell[]): HazeGrid | null {
  if (cells.length === 0) return null
  const lats = cells.map((c) => c[0])
  const lons = cells.map((c) => c[1])
  const west = Math.min(...lons) - 1
  const east = Math.max(...lons) + 1
  const south = Math.min(...lats) - 1
  const north = Math.max(...lats) + 1
  const columns = Math.round(east - west) + 1
  const rows = Math.round(north - south) + 1
  const slots: (SmokeCell | undefined)[] = new Array(columns * rows).fill(undefined)
  for (const cell of cells) slots[Math.round(cell[0] - south) * columns + Math.round(cell[1] - west)] = cell
  return { west, south, east, north, columns, rows, cells: slots }
}

type Stop = [pm: number, r: number, g: number, b: number, a: number]

export const hazeStops: Record<'light' | 'dark', Stop[]> = {
  light: [
    [12, 150, 132, 104, 0],
    [35, 146, 122, 90, 0.3],
    [55, 138, 100, 66, 0.46],
    [150, 124, 58, 40, 0.62],
    [300, 92, 26, 52, 0.74],
  ],
  dark: [
    [12, 206, 190, 164, 0],
    [35, 206, 184, 150, 0.24],
    [55, 216, 168, 118, 0.36],
    [150, 226, 120, 84, 0.5],
    [300, 214, 84, 128, 0.62],
  ],
}

export function hazeColor(pm: number, stops: Stop[]): [number, number, number, number] {
  if (pm <= stops[0][0]) return [stops[0][1], stops[0][2], stops[0][3], 0]
  for (let i = 1; i < stops.length; i++) {
    const [top, ...to] = stops[i]
    if (pm > top) continue
    const [bottom, ...from] = stops[i - 1]
    const f = (pm - bottom) / (top - bottom)
    return from.map((v, n) => v + (to[n] - v) * f) as [number, number, number, number]
  }
  const last = stops[stops.length - 1]
  return [last[1], last[2], last[3], last[4]]
}

const PER_DEGREE = 9
const RAD = Math.PI / 180

function mercator(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))
}

export function sizeOf(grid: HazeGrid): { width: number; height: number } {
  return { width: Math.round((grid.east - grid.west) * PER_DEGREE), height: Math.round((grid.north - grid.south) * PER_DEGREE) }
}

export function paintHaze(canvas: HTMLCanvasElement, grid: HazeGrid, hours: number, stepHours: number, stops: Stop[]) {
  const context = canvas.getContext('2d')
  if (!context) return
  const { width, height } = canvas
  const values = grid.cells.map((c) => (c ? pmAt(c, hours, stepHours) : 0))
  const image = context.createImageData(width, height)
  const top = mercator(grid.north)
  const bottom = mercator(grid.south)
  const ease = (f: number) => f * f * (3 - 2 * f)
  for (let y = 0; y < height; y++) {
    const m = top + ((y + 0.5) / height) * (bottom - top)
    const lat = (2 * Math.atan(Math.exp(m)) - Math.PI / 2) / RAD
    const gy = Math.max(0, Math.min(grid.rows - 1.001, lat - grid.south))
    const row = Math.floor(gy)
    const fy = ease(gy - row)
    for (let x = 0; x < width; x++) {
      const gx = Math.min(grid.columns - 1.001, ((x + 0.5) / width) * (grid.east - grid.west))
      const column = Math.floor(gx)
      const fx = ease(gx - column)
      const at = row * grid.columns + column
      const low = values[at] + (values[at + 1] - values[at]) * fx
      const high = values[at + grid.columns] + (values[at + grid.columns + 1] - values[at + grid.columns]) * fx
      const [r, g, b, a] = hazeColor(low + (high - low) * fy, stops)
      const o = (y * width + x) * 4
      image.data[o] = r
      image.data[o + 1] = g
      image.data[o + 2] = b
      image.data[o + 3] = a * 255
    }
  }
  context.putImageData(image, 0, 0)
}
