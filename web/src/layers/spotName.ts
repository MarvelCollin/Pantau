import { nearestTown } from '../map/towns.ts'
import { reportPlace } from './facts.ts'

const KNOWN_KM = 500

export function spotName(lon: number, lat: number): string {
  if (nearestTown([lon, lat]).km > KNOWN_KM) return 'This spot'
  const name = reportPlace({ lon, lat })
  return name[0].toUpperCase() + name.slice(1)
}
