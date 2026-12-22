import { distanceKm, type LonLat } from '../lib/geo'
import { towns } from './overview'

export function nearestTown(at: LonLat) {
  return towns.map(([name, region, lon, lat]) => ({ name, region, km: distanceKm([lon, lat], at) })).sort((a, b) => a.km - b.km)[0]
}
