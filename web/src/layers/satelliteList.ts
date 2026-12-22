import type { OMMJsonObject } from 'satellite.js'

const STATIONS = ['25544', '48274']

const friendly: Record<string, string> = {
  '25544': 'International Space Station',
  '48274': 'Tiangong space station',
  '20580': 'Hubble Space Telescope',
}

function isDebris(name: string): boolean {
  return /\bR\/B\b|\bDEB\b|\bROCKET\b/i.test(name)
}

function fliesWith(a: OMMJsonObject, b: OMMJsonObject): boolean {
  const near = (x: unknown, y: unknown, gap: number) => Math.abs(Number(x) - Number(y)) < gap
  return near(a.MEAN_MOTION, b.MEAN_MOTION, 0.02) && near(a.INCLINATION, b.INCLINATION, 0.05) && near(a.RA_OF_ASC_NODE, b.RA_OF_ASC_NODE, 1)
}

export function satelliteName(o: Pick<OMMJsonObject, 'NORAD_CAT_ID' | 'OBJECT_NAME'>): string {
  return friendly[String(o.NORAD_CAT_ID)] ?? o.OBJECT_NAME
}

export function tidySatellites(list: OMMJsonObject[]): OMMJsonObject[] {
  const stations = list.filter((o) => STATIONS.includes(String(o.NORAD_CAT_ID)))
  const seen = new Set<string>()
  return list.filter((o) => {
    const id = String(o.NORAD_CAT_ID)
    if (seen.has(id)) return false
    seen.add(id)
    if (STATIONS.includes(id)) return true
    return !isDebris(o.OBJECT_NAME) && !stations.some((s) => fliesWith(s, o))
  })
}
