import { fetchJson, round, UpstreamError } from '../lib/http.js'
import { SIPONGI_API } from './karhutla.js'

export type AirCategory = 'good' | 'moderate' | 'unhealthy' | 'very_unhealthy' | 'hazardous'

export interface AirStation {
  id: string
  city: string
  province: string
  address: string
  time: number
  ispu: number
  category: AirCategory
  lat: number
  lon: number
}

interface AqmsFeature {
  geometry?: { coordinates?: [number | string, number | string] }
  properties?: {
    alamat?: string
    kota?: string
    provinsi?: string
    waktu?: string
    nilai?: string | number | null
    val?: string | number | null
    cat?: string
  }
}

const categories: Record<string, AirCategory> = {
  BAIK: 'good',
  SEDANG: 'moderate',
  'TIDAK SEHAT': 'unhealthy',
  'SANGAT TIDAK SEHAT': 'very_unhealthy',
  BERBAHAYA: 'hazardous',
}

const WITA = ['bali', 'nusa tenggara', 'kalimantan selatan', 'kalimantan timur', 'kalimantan utara', 'sulawesi', 'gorontalo']
const WIT = ['maluku', 'papua']

function zoneHoursAhead(province: string): number {
  const p = province.toLowerCase()
  if (WIT.some((z) => p.includes(z))) return 2
  if (WITA.some((z) => p.includes(z))) return 1
  return 0
}

const CLOCK_SLACK_MS = 5 * 60_000

export interface Reading {
  id: string
  raw: string
  province: string
}

function asWib(raw: string): number {
  return Date.parse(`${raw.trim().replace(' ', 'T')}+07:00`)
}

export function readingTimes(readings: Reading[], now: number, localClocks: Set<string>): Map<string, number> {
  const western = readings.filter((r) => zoneHoursAhead(r.province) === 0).map((r) => asWib(r.raw))
  const newest = Math.max(...western.filter((t) => t <= now + CLOCK_SLACK_MS))
  const limit = Number.isFinite(newest) ? newest : now
  const times = new Map<string, number>()
  for (const { id, raw, province } of readings) {
    const time = asWib(raw)
    const ahead = zoneHoursAhead(province)
    if (ahead > 0 && time > now + CLOCK_SLACK_MS) localClocks.add(id)
    const at = ahead > 0 && (time > limit || localClocks.has(id)) ? time - ahead * 3600_000 : time
    if (at <= now + CLOCK_SLACK_MS) times.set(id, at)
  }
  return times
}

function categoryFor(ispu: number): AirCategory {
  if (ispu <= 50) return 'good'
  if (ispu <= 100) return 'moderate'
  if (ispu <= 200) return 'unhealthy'
  if (ispu <= 300) return 'very_unhealthy'
  return 'hazardous'
}

export function ispuOf(p: { nilai?: string | number | null; val?: string | number | null } | undefined): number | undefined {
  const raw = [p?.nilai, p?.val].map((v) => String(v ?? '').trim()).find((v) => v !== '')
  const ispu = Number(raw)
  return raw !== undefined && Number.isFinite(ispu) && ispu >= 0 ? ispu : undefined
}

const localClocks = new Set<string>()

export async function loadAir(): Promise<AirStation[]> {
  const body = await fetchJson<{ features?: AqmsFeature[] }>('SiPongi AQMS', `${SIPONGI_API}/aqms`, { timeoutMs: 15000 })
  if (!Array.isArray(body.features)) throw new UpstreamError('SiPongi AQMS', 502)

  const stations = new Map<string, { p: NonNullable<AqmsFeature['properties']>; lat: number; lon: number; ispu: number }>()
  for (const { geometry, properties: p } of body.features) {
    const lon = Number(geometry?.coordinates?.[0])
    const lat = Number(geometry?.coordinates?.[1])
    const ispu = ispuOf(p)
    if (!p || !Number.isFinite(lat) || !Number.isFinite(lon) || ispu === undefined) continue
    const id = `${round(lat, 4)},${round(lon, 4)}`
    if (!stations.has(id)) stations.set(id, { p, lat, lon, ispu })
  }

  const readings = [...stations].map(([id, { p }]) => ({ id, raw: p.waktu ?? '', province: p.provinsi ?? '' }))
  const times = readingTimes(readings, Date.now(), localClocks)

  const out: AirStation[] = []
  for (const [id, { p, lat, lon, ispu }] of stations) {
    const time = times.get(id)
    if (time === undefined) continue
    out.push({
      id,
      city: (p.kota ?? '').trim() || 'Unknown city',
      province: (p.provinsi ?? '').trim(),
      address: (p.alamat ?? '').trim(),
      time,
      ispu: Math.round(ispu),
      category: categories[(p.cat ?? '').trim().toUpperCase()] ?? categoryFor(ispu),
      lat: round(lat, 5),
      lon: round(lon, 5),
    })
  }
  if (out.length === 0) throw new UpstreamError('SiPongi AQMS', 502)
  return out.sort((a, b) => b.ispu - a.ispu)
}
