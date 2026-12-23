import { distanceKm } from '../lib/geo.js'

export interface HeatSite {
  name: string
  lat: number
  lon: number
}

const SITE_KM = 4

export const HEAT_SITES: HeatSite[] = [
  { name: 'Weda Bay industrial park', lat: 0.48, lon: 127.995 },
  { name: 'Obi nickel smelters', lat: -1.5614, lon: 127.421 },
  { name: 'Sorowako nickel smelter', lat: -2.5736, lon: 121.378 },
  { name: 'Morowali industrial park', lat: -2.8295, lon: 122.168 },
  { name: 'Morowali industrial park', lat: -2.8679, lon: 122.1771 },
  { name: 'North Morowali nickel smelters', lat: -2.0166, lon: 121.4312 },
  { name: 'Konawe nickel smelters', lat: -3.9075, lon: 122.4193 },
  { name: 'Pomalaa nickel smelter', lat: -4.18, lon: 121.5932 },
  { name: 'Bantaeng nickel smelter', lat: -5.5827, lon: 120.0642 },
  { name: 'Cilegon steelworks', lat: -6.0028, lon: 106.0002 },
]

export function industryAt(lat: number, lon: number): string | undefined {
  return HEAT_SITES.find((site) => distanceKm(site, { lat, lon }) <= SITE_KM)?.name
}
