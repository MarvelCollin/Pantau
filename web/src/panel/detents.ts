import type { Detent } from '../state/store'

export type Stops = Record<Detent, number>

const FLING = 0.45

export function sheetStops(height: number, head: number, topGap: number, content = Infinity): Stops {
  const full = Math.round(Math.max(Math.min(240, height - topGap), Math.min(height - topGap, content)))
  const peek = Math.round(Math.max(104, Math.min(head + 14, height * 0.42)))
  const half = Math.round(Math.min(full, Math.max(height * 0.44, peek + 96)))
  return { peek: Math.min(peek, full), half, full }
}

export function flingTarget(visible: number, speed: number, stops: Stops): Detent {
  const order: Detent[] = ['peek', 'half', 'full']
  if (Math.abs(speed) > FLING) {
    if (speed < 0) return order.find((d) => stops[d] > visible + 4) ?? 'full'
    return [...order].reverse().find((d) => stops[d] < visible - 4) ?? 'peek'
  }
  return order.reduce((best, d) => (Math.abs(stops[d] - visible) < Math.abs(stops[best] - visible) ? d : best), 'peek' as Detent)
}
