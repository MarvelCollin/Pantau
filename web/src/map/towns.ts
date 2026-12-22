import { distanceKm, type LonLat } from '../lib/geo.ts'
import { towns } from './overview.ts'

export function nearestTown(at: LonLat) {
  return towns.map(([name, region, lon, lat]) => ({ name, region, lon, lat, km: distanceKm([lon, lat], at) })).sort((a, b) => a.km - b.km)[0]
}
