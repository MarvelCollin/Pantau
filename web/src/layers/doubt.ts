import type { AirStation } from './air'

export const ISPU_TOP = 500
const BACKED_BY = 200

export function isDoubtful(station: Pick<AirStation, 'id' | 'ispu' | 'province'>, all: Pick<AirStation, 'id' | 'ispu' | 'province'>[]): boolean {
  return station.ispu > ISPU_TOP && !all.some((o) => o.id !== station.id && o.province === station.province && o.ispu > BACKED_BY)
}
