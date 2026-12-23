import { names, rows, symbols } from './worldGrid.ts'

const CELL = 1

export function oceanAt(lon: number, lat: number): string {
  const row = rows[Math.max(0, Math.min(rows.length - 1, Math.floor((90 - lat) / CELL)))]
  let left = Math.floor(((((lon + 180) % 360) + 360) % 360) / CELL)
  let i = 0
  while ((left -= symbols.indexOf(row[i + 1]) + 1) >= 0) i += 2
  return names[symbols.indexOf(row[i])]
}
