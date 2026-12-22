export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface Size {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export const noInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

const MIN_OPEN = 80

function fit(size: number, start: number, end: number): [number, number] {
  const room = Math.max(0, size - MIN_OPEN)
  const total = start + end
  if (total <= room || total === 0) return [start, end]
  return [(start / total) * room, (end / total) * room]
}

export function clampInsets(size: Size, insets: Insets): Insets {
  const [left, right] = fit(size.width, Math.max(0, insets.left), Math.max(0, insets.right))
  const [top, bottom] = fit(size.height, Math.max(0, insets.top), Math.max(0, insets.bottom))
  return { top, right, bottom, left }
}

export function openRect(size: Size, insets: Insets): Rect {
  const i = clampInsets(size, insets)
  return { left: i.left, top: i.top, right: size.width - i.right, bottom: size.height - i.bottom }
}

export function openCentre(size: Size, insets: Insets): Point {
  const r = openRect(size, insets)
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
}

export function isRevealed(point: Point, size: Size, insets: Insets, margin: number): boolean {
  const r = openRect(size, insets)
  const mx = Math.min(margin, (r.right - r.left) / 3)
  const my = Math.min(margin, (r.bottom - r.top) / 3)
  return point.x >= r.left + mx && point.x <= r.right - mx && point.y >= r.top + my && point.y <= r.bottom - my
}
