import { distanceKm, type LonLat } from '../lib/geo.ts'

interface Placed {
  id: string
  source: string
  online: boolean
  lon: number
  lat: number
}

export function nearFirst<T extends { id: string }>(items: T[], cameras: Placed[], centre: LonLat): T[] {
  const known = new Map(cameras.map((c) => [c.id, c]))
  const rank = ({ id }: T) => {
    const c = known.get(id)
    if (!c) return Infinity
    return distanceKm([c.lon, c.lat], centre) + (c.source === 'LTA Singapore' ? 1e5 : 0) + (c.online ? 0 : 1e6)
  }
  return items
    .map((item) => ({ item, at: rank(item) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map(({ item }) => item)
}
