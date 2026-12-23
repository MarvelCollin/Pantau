import { Loaded } from '../lib/cache.js'
import { fetchText, round, UpstreamError } from '../lib/http.js'
import { industryAt } from './industry.js'

export type FireSatellite = 'n' | 'n21'

export type Fire = [lat: number, lon: number, frp: number, confidence: 'l' | 'n' | 'h', time: number, night: 0 | 1, satellite: FireSatellite, industry?: string]

interface FireFeed {
  name: string
  satellite: FireSatellite
  path: string
}

const BASE = 'https://firms.modaps.eosdis.nasa.gov/data/active_fire'
const FEEDS: FireFeed[] = [
  { name: 'NOAA-20', satellite: 'n', path: 'noaa-20-viirs-c2/csv/J1_VIIRS_C2_SouthEast_Asia_24h.csv' },
  { name: 'NOAA-21', satellite: 'n21', path: 'noaa-21-viirs-c2/csv/J2_VIIRS_C2_SouthEast_Asia_24h.csv' },
]
const BOX = { south: -12, north: 8, west: 94, east: 142 }
const WINDOW_MS = 24 * 3600_000
const CLOCK_SLACK_MS = 10 * 60_000

export function parseFires(csv: string, satellite: FireSatellite, now: number): Fire[] {
  const lines = csv.split(/\r?\n/)
  const header = lines[0]?.split(',') ?? []
  const col = (name: string) => header.indexOf(name)
  const iLat = col('latitude')
  const iLon = col('longitude')
  const iFrp = col('frp')
  const iConf = col('confidence')
  const iDate = col('acq_date')
  const iTime = col('acq_time')
  const iDn = col('daynight')
  if ([iLat, iLon, iFrp, iConf, iDate, iTime].some((i) => i < 0)) throw new UpstreamError('NASA FIRMS', 502)

  let current = 0
  const out: Fire[] = []
  for (const line of lines.slice(1)) {
    const row = line.split(',')
    if (row.length < header.length) continue
    const hhmm = row[iTime].padStart(4, '0')
    const time = Date.parse(`${row[iDate]}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`)
    if (!(time > now - WINDOW_MS && time <= now + CLOCK_SLACK_MS)) continue
    current++
    const lat = Number(row[iLat])
    const lon = Number(row[iLon])
    if (!(lat >= BOX.south && lat <= BOX.north && lon >= BOX.west && lon <= BOX.east)) continue
    const industry = industryAt(lat, lon)
    const conf = row[iConf].charAt(0).toLowerCase()
    const fire: Fire = [
      round(lat, 3),
      round(lon, 3),
      round(Number(row[iFrp]) || 0, 1),
      conf === 'h' ? 'h' : conf === 'l' ? 'l' : 'n',
      time / 1000,
      row[iDn]?.trim() === 'N' ? 1 : 0,
      satellite,
    ]
    if (industry) fire.push(industry)
    out.push(fire)
  }
  if (current === 0) throw new UpstreamError('NASA FIRMS', 502)
  return out
}

export async function loadFires(): Promise<Loaded<Fire[]>> {
  const results = await Promise.allSettled(
    FEEDS.map(async ({ satellite, path }) => parseFires(await fetchText('NASA FIRMS', `${BASE}/${path}`, { timeoutMs: 20000 }), satellite, Date.now())),
  )
  const missing = FEEDS.filter((_, i) => results[i].status === 'rejected').map((f) => f.name)
  if (missing.length === FEEDS.length) throw new UpstreamError('NASA FIRMS', 502)
  const fires = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  return new Loaded(
    fires.sort((a, b) => b[4] - a[4]),
    { missing, retryInSec: missing.length > 0 ? 300 : undefined },
  )
}
