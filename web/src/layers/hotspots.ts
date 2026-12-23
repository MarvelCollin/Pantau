import type { Karhutla, KarhutlaHotspot } from './karhutla'

export interface ProvinceFires {
  province: string
  high: number
  strongest: KarhutlaHotspot
}

export function industryOf(h: KarhutlaHotspot): string | undefined {
  return h[8] || undefined
}

export function isFire(h: KarhutlaHotspot): boolean {
  return !h[7] && !h[8]
}

export function provinceFires(data: Karhutla): ProvinceFires[] {
  const rows = new Map<string, ProvinceFires>()
  for (const h of data.hotspots) {
    if (!isFire(h) || h[2] !== 'h') continue
    const province = data.places[h[5]]?.[3]
    if (!province) continue
    const row = rows.get(province)
    if (!row) rows.set(province, { province, high: 1, strongest: h })
    else {
      row.high++
      if (h[6] > row.strongest[6]) row.strongest = h
    }
  }
  return [...rows.values()].sort((a, b) => b.high - a.high)
}
