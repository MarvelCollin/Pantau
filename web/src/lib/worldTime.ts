import { homeZone, zoneName } from './time.ts'
import { countryName, isIndonesia } from './place.ts'

const ZONES: Record<string, string> = {
  AE: 'Asia/Dubai', AT: 'Europe/Vienna', BD: 'Asia/Dhaka', BE: 'Europe/Brussels', BH: 'Asia/Bahrain', BN: 'Asia/Brunei', BT: 'Asia/Thimphu', CC: 'Indian/Cocos', CH: 'Europe/Zurich', CN: 'Asia/Shanghai', CX: 'Indian/Christmas', DE: 'Europe/Berlin', EG: 'Africa/Cairo', ES: 'Europe/Madrid', ET: 'Africa/Addis_Ababa', FI: 'Europe/Helsinki', FJ: 'Pacific/Fiji', FR: 'Europe/Paris', GB: 'Europe/London', GU: 'Pacific/Guam', HK: 'Asia/Hong_Kong', IL: 'Asia/Jerusalem', IN: 'Asia/Kolkata', IR: 'Asia/Tehran', IT: 'Europe/Rome', JO: 'Asia/Amman', JP: 'Asia/Tokyo', KE: 'Africa/Nairobi', KH: 'Asia/Phnom_Penh', KR: 'Asia/Seoul', KW: 'Asia/Kuwait', KZ: 'Asia/Almaty', LA: 'Asia/Vientiane', LK: 'Asia/Colombo', LU: 'Europe/Luxembourg', MM: 'Asia/Yangon', MN: 'Asia/Ulaanbaatar', MO: 'Asia/Macau', MU: 'Indian/Mauritius', MV: 'Indian/Maldives', MY: 'Asia/Kuala_Lumpur', NC: 'Pacific/Noumea', NL: 'Europe/Amsterdam', NP: 'Asia/Kathmandu', NZ: 'Pacific/Auckland', OM: 'Asia/Muscat', PG: 'Pacific/Port_Moresby', PH: 'Asia/Manila', PK: 'Asia/Karachi', PL: 'Europe/Warsaw', PW: 'Pacific/Palau', QA: 'Asia/Qatar', RE: 'Indian/Reunion', SA: 'Asia/Riyadh', SB: 'Pacific/Guadalcanal', SC: 'Indian/Mahe', SG: 'Asia/Singapore', TH: 'Asia/Bangkok', TL: 'Asia/Dili', TR: 'Europe/Istanbul', TW: 'Asia/Taipei', UZ: 'Asia/Tashkent', VN: 'Asia/Ho_Chi_Minh', VU: 'Pacific/Efate', ZA: 'Africa/Johannesburg',
}

const OTHER_NAMES: Record<string, string> = { 'Hong Kong': 'HK', Macau: 'MO', Turkey: 'TR', Myanmar: 'MM', 'Russian Federation': 'RU', 'East Timor': 'TL' }

function australia(lon: number, lat: number): string {
  if (lon < 129) return 'Australia/Perth'
  if (lon < 138) return lat > -26 ? 'Australia/Darwin' : 'Australia/Adelaide'
  if (lat > (lon < 152.2 ? -29 : -28.25)) return 'Australia/Brisbane'
  if (lon < 141) return 'Australia/Adelaide'
  return lon < 142 && lat > -33 ? 'Australia/Broken_Hill' : 'Australia/Sydney'
}

function unitedStates(lon: number, lat: number): string {
  if (lon < -154 && lat < 24) return 'Pacific/Honolulu'
  if (lon < -130) return 'America/Anchorage'
  if (lon < -114.8) return 'America/Los_Angeles'
  if (lon < -109 && lat < 37) return 'America/Phoenix'
  if (lon < -102) return 'America/Denver'
  return lon < -86.5 ? 'America/Chicago' : 'America/New_York'
}

function canada(lon: number): string {
  if (lon < -120) return 'America/Vancouver'
  if (lon < -110) return 'America/Edmonton'
  if (lon < -90) return 'America/Winnipeg'
  return lon < -68 ? 'America/Toronto' : 'America/Halifax'
}

function russia(lon: number): string {
  if (lon < 49.9) return 'Europe/Moscow'
  if (lon < 54) return 'Europe/Samara'
  if (lon < 68) return 'Asia/Yekaterinburg'
  if (lon < 75) return 'Asia/Omsk'
  if (lon < 98) return 'Asia/Krasnoyarsk'
  if (lon < 115) return 'Asia/Irkutsk'
  if (lon < 131) return 'Asia/Yakutsk'
  if (lon < 142) return 'Asia/Vladivostok'
  return lon < 155 ? 'Asia/Magadan' : 'Asia/Kamchatka'
}

const WIDE: Record<string, (lon: number, lat: number) => string> = { AU: australia, US: unitedStates, CA: canada, RU: russia }

function codeOf(country: string): string | undefined {
  if (/^[A-Z]{2}$/.test(country)) return country
  return OTHER_NAMES[country] ?? [...Object.keys(ZONES), ...Object.keys(WIDE)].find((code) => countryName(code) === country)
}

export function clockThere(time: number, airport: { country: string; lon: number; lat: number }, here = zoneName(homeZone)): string | undefined {
  if (isIndonesia(airport.country)) return undefined
  const code = codeOf(airport.country) ?? ''
  const timeZone = WIDE[code]?.(airport.lon, airport.lat) ?? ZONES[code]
  if (!timeZone) return undefined
  const read = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(time)
  const there = read(timeZone)
  return there === read(here) ? undefined : there
}
