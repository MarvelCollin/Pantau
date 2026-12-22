import { plural } from '../lib/format.ts'
import { distanceKm } from '../lib/geo.ts'
import type { LayerState } from '../state/store'
import type { Flight } from './aircraft'

const AT_AIRPORT_KM = 15

export function groundText(flight: Pick<Flight, 'lon' | 'lat' | 'route'>, code: string): string {
  if (!flight.route) return 'on the ground'
  const { from, to } = flight.route
  const near = (a: { lon: number; lat: number }) => distanceKm([flight.lon, flight.lat], [a.lon, a.lat]) < AT_AIRPORT_KM
  if (near(to)) return to.code === code ? 'landed' : `landed in ${to.city}`
  if (near(from)) return from.code === code ? 'on the ground, has not left yet' : `on the ground in ${from.city}`
  return 'on the ground'
}

export function airportNote(flying: number, parked: number, feed: LayerState | undefined): string {
  if (flying + parked === 0) {
    if (feed === 'error' || feed === 'needs_key') return 'Planes cannot be loaded right now, so this list is empty.'
    if (feed !== 'ready' && feed !== 'stale') return 'Looking for planes to and from here.'
    return 'No plane to or from here is in the air near Indonesia right now.'
  }
  const air = `${flying === 0 ? 'No plane' : plural(flying, 'plane')} in the air to or from here`
  return parked === 0 ? `${air}.` : `${air}, ${parked} on the ground.`
}
