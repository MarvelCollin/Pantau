import { homeZone, zoneName } from './time.ts'
import { isIndonesia } from './place.ts'

const ZONES: Record<string, string> = {
  AE: 'Asia/Dubai', BD: 'Asia/Dhaka', BH: 'Asia/Bahrain', BN: 'Asia/Brunei', CN: 'Asia/Shanghai', DE: 'Europe/Berlin', EG: 'Africa/Cairo', ET: 'Africa/Addis_Ababa', FJ: 'Pacific/Fiji', FR: 'Europe/Paris', GB: 'Europe/London', GU: 'Pacific/Guam', HK: 'Asia/Hong_Kong', IN: 'Asia/Kolkata', IT: 'Europe/Rome', JP: 'Asia/Tokyo', KH: 'Asia/Phnom_Penh', KR: 'Asia/Seoul', KW: 'Asia/Kuwait', LA: 'Asia/Vientiane', LK: 'Asia/Colombo', MM: 'Asia/Yangon', MO: 'Asia/Macau', MU: 'Indian/Mauritius', MV: 'Indian/Maldives', MY: 'Asia/Kuala_Lumpur', NL: 'Europe/Amsterdam', NZ: 'Pacific/Auckland', OM: 'Asia/Muscat', PG: 'Pacific/Port_Moresby', PH: 'Asia/Manila', PK: 'Asia/Karachi', PW: 'Pacific/Palau', QA: 'Asia/Qatar', SA: 'Asia/Riyadh', SG: 'Asia/Singapore', TH: 'Asia/Bangkok', TL: 'Asia/Dili', TR: 'Europe/Istanbul', TW: 'Asia/Taipei', VN: 'Asia/Ho_Chi_Minh', ZA: 'Africa/Johannesburg',
}

function australia(lon: number, lat: number): string {
  if (lon < 129) return 'Australia/Perth'
  if (lon < 138) return lat > -26 ? 'Australia/Darwin' : 'Australia/Adelaide'
  if (lat > -29) return 'Australia/Brisbane'
  return lon < 141 ? 'Australia/Adelaide' : 'Australia/Sydney'
}

export function clockThere(time: number, airport: { country: string; lon: number; lat: number }, here = zoneName(homeZone)): string | undefined {
  if (isIndonesia(airport.country)) return undefined
  const timeZone = airport.country === 'AU' ? australia(airport.lon, airport.lat) : ZONES[airport.country]
  if (!timeZone) return undefined
  const read = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(time)
  const there = read(timeZone)
  return there === read(here) ? undefined : there
}
