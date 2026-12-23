import { Loaded } from '../lib/cache.js'
import { distanceKm } from '../lib/geo.js'
import { fetchJson, round, UpstreamError } from '../lib/http.js'
import { memoryStore, withLastGood } from '../lib/lastGood.js'

export interface Quake {
  id: string
  source: 'BMKG' | 'USGS'
  time: number
  lat: number
  lon: number
  mag: number
  depthKm: number
  place: string
  felt?: string
  tsunami?: string
  tsunamiRisk?: boolean
  shakemap?: string
  url?: string
}

interface BmkgQuake {
  DateTime: string
  Coordinates: string
  Magnitude: string
  Kedalaman: string
  Wilayah: string
  Potensi?: string
  Dirasakan?: string
  Shakemap?: string
}

interface BmkgFeed {
  Infogempa: { gempa: BmkgQuake | BmkgQuake[] }
}

interface UsgsFeed {
  features: {
    id: string
    properties: { mag: number | null; place: string | null; time: number; url: string; tsunami: number; felt: number | null }
    geometry: { coordinates: [number, number, number] }
  }[]
}

const BMKG = 'https://data.bmkg.go.id/DataMKG/TEWS/'
const BMKG_SHAKEMAP = 'https://cdn.bmkg.go.id/'
const REGION = { south: -20, north: 15, west: 85, east: 155 }

const directions: Record<string, string> = {
  utara: 'north',
  selatan: 'south',
  barat: 'west',
  timur: 'east',
  baratlaut: 'north-west',
  baratdaya: 'south-west',
  timurlaut: 'north-east',
  tenggara: 'south-east',
}

const keepUpper = new Set(['NTT', 'NTB', 'DIY', 'DKI'])

function placeName(raw: string): string {
  return raw
    .replace(/^KAB-/, 'KAB. ')
    .split('-')
    .map((part) =>
      keepUpper.has(part)
        ? part
        : part
            .toLowerCase()
            .replace(/^kep\./, 'kep. ')
            .replace(/(^|[\s.])(\p{L})/gu, (_, lead: string, ch: string) => lead + ch.toUpperCase()),
    )
    .join(', ')
}

export function englishPlace(wilayah: string): string {
  const text = wilayah.trim()
  const m = /^(?:pusat gempa berada di (laut|darat) )?(\d+(?:[.,]\d+)?)\s*km\s+(?:arah\s+)?(barat\s*laut|barat\s*daya|timur\s*laut|tenggara|utara|selatan|barat|timur)\s+(.+)$/i.exec(text)
  if (!m) return text
  const where = m[1] ? (m[1].toLowerCase() === 'laut' ? 'At sea, ' : 'On land, ') : ''
  const direction = directions[m[3].toLowerCase().replace(/\s+/g, '')]
  const place = /^[A-Z0-9.\s-]+$/.test(m[4]) ? placeName(m[4]) : m[4]
  return `${where}${m[2]} km ${direction} of ${place}`
}

const NO_TSUNAMI = 'No tsunami threat'
const TSUNAMI_OVER = 'The tsunami warning has ended'
const TSUNAMI_POSSIBLE = 'Tsunami possible, follow BMKG and local authorities'
const FELT_ONLY = 'Felt by people, shared by BMKG as information'

const absent = /\b(?:tidak|tak|tanpa|bukan|no|not)\b(?:\s+(?:ada|akan|ber\w*|menimbulkan|memicu|menyebabkan|mengakibatkan|memiliki|terjadi|terdeteksi|potensi|ancaman|bahaya|gelombang)){0,4}\s+tsunami\b|\btsunami\s+(?:tidak|nihil)\b/iu
const over = /(?<!\b(?:belum|tidak|not)\s+(?:[\p{L}]+\s+)?)\b(?:berakhir|diakhiri|dicabut|dibatalkan|ended|cancell?ed)\b/iu
const plainRisk = /^(?:gempa ini )?berpotensi tsunami$/i

export function tsunamiNote(potensi?: string): Pick<Quake, 'tsunami' | 'tsunamiRisk'> {
  const text = (potensi ?? '').replace(/\s+/g, ' ').trim()
  if (!/tsunami/i.test(text)) return { tsunami: /dirasakan/i.test(text) ? FELT_ONLY : text || undefined, tsunamiRisk: false }
  if (over.test(text)) return { tsunami: TSUNAMI_OVER, tsunamiRisk: false }
  if (absent.test(text)) return { tsunami: NO_TSUNAMI, tsunamiRisk: false }
  return { tsunami: plainRisk.test(text) ? TSUNAMI_POSSIBLE : `${TSUNAMI_POSSIBLE}. BMKG: ${text}`, tsunamiRisk: true }
}

function severity({ tsunami, tsunamiRisk }: Quake): number {
  if (tsunamiRisk) return 4
  if (tsunami === TSUNAMI_OVER) return 3
  if (tsunami === NO_TSUNAMI) return 2
  return tsunami ? 1 : 0
}

export function fromBmkg(q: BmkgQuake): Quake | null {
  const [lat, lon] = q.Coordinates.split(',').map(Number)
  const time = Date.parse(q.DateTime)
  const mag = Number(q.Magnitude)
  if (![lat, lon, time, mag].every(Number.isFinite)) return null
  return {
    id: `bmkg-${time / 1000}`,
    source: 'BMKG',
    time,
    lat,
    lon,
    mag,
    depthKm: Number.parseFloat(q.Kedalaman) || 0,
    place: englishPlace(q.Wilayah),
    felt: q.Dirasakan,
    ...tsunamiNote(q.Potensi),
    shakemap: q.Shakemap ? BMKG_SHAKEMAP + q.Shakemap : undefined,
  }
}

async function bmkgFile(name: string): Promise<Quake[]> {
  const feed = await fetchJson<BmkgFeed>('BMKG', BMKG + name)
  const gempa = feed.Infogempa?.gempa
  const quakes = (Array.isArray(gempa) ? gempa : gempa ? [gempa] : []).map(fromBmkg).filter((q): q is Quake => q !== null)
  if (quakes.length === 0) throw new UpstreamError('BMKG', 502)
  return quakes
}

async function usgs(): Promise<Quake[]> {
  const feed = await fetchJson<UsgsFeed>('USGS', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson')
  if (!feed.features?.length) throw new UpstreamError('USGS', 502)
  return feed.features
    .filter((f) => f.properties.mag !== null)
    .map((f) => ({
      id: `usgs-${f.id}`,
      source: 'USGS' as const,
      time: f.properties.time,
      lat: round(f.geometry.coordinates[1]),
      lon: round(f.geometry.coordinates[0]),
      mag: round(f.properties.mag ?? 0, 1),
      depthKm: round(f.geometry.coordinates[2], 1),
      place: f.properties.place ?? 'Unknown area',
      tsunami: f.properties.tsunami ? 'Tsunami flag raised by USGS' : undefined,
      tsunamiRisk: false,
      url: f.properties.url,
    }))
}

function pairUp(first: Quake[], second: Quake[], maxGapMs: number, maxKm: number): Map<Quake, Quake> {
  const near = first
    .flatMap((a) => second.map((b) => ({ a, b, gapMs: Math.abs(a.time - b.time) })))
    .filter(({ a, b, gapMs }) => gapMs < maxGapMs && distanceKm(a, b) < maxKm)
    .sort((x, y) => x.gapMs - y.gapMs)
  const pairs = new Map<Quake, Quake>()
  const taken = new Set<Quake>()
  for (const { a, b } of near) {
    if (pairs.has(a) || taken.has(b)) continue
    pairs.set(a, b)
    taken.add(b)
  }
  return pairs
}

const CORRECTED_MS = 60_000
const CORRECTED_KM = 50

export function joinBmkg(newestFirst: Quake[][]): Quake[] {
  return newestFirst.reduce<Quake[]>((known, older) => {
    const pairs = pairUp(known, older, CORRECTED_MS, CORRECTED_KM)
    const joined = known.map((q) => {
      const old = pairs.get(q)
      if (!old) return q
      const { tsunami, tsunamiRisk } = severity(old) > severity(q) ? old : q
      return { ...q, felt: q.felt ?? old.felt, shakemap: q.shakemap ?? old.shakemap, tsunami, tsunamiRisk }
    })
    const used = new Set(pairs.values())
    return [...joined, ...older.filter((q) => !used.has(q))]
  }, [])
}

const SAME_QUAKE_MS = 120_000
const SAME_QUAKE_KM = 150

export function mergeQuakes(local: Quake[], world: Quake[]): Quake[] {
  const matched = pairUp(world, local, SAME_QUAKE_MS, SAME_QUAKE_KM)
  return [...local, ...world.filter((u) => !matched.has(u))].sort((a, b) => b.time - a.time)
}

const KEEP_MS = 24 * 3600_000
const RETRY_SEC = 45

function keepingLast(source: string, load: () => Promise<Quake[]>): () => Promise<Loaded<Quake[]>> {
  const store = memoryStore<Quake[]>()
  return () =>
    withLastGood(async () => ({ items: await load(), fetchedAt: Date.now() }), {
      source,
      store,
      isValid: (items) => items.length > 0,
      patienceMs: 10_000,
      retryInSec: RETRY_SEC,
      maxAgeMs: KEEP_MS,
    })
}

const bmkgFeeds = ['autogempa.json', 'gempaterkini.json', 'gempadirasakan.json'].map((file) => keepingLast('BMKG', () => bmkgFile(file)))
const usgsFeed = keepingLast('USGS', usgs)

export async function loadQuakes(): Promise<Loaded<Quake[]>> {
  const results = await Promise.allSettled([...bmkgFeeds, usgsFeed].map((load) => load()))
  const feeds = results.map((r, i) => ({ source: i < bmkgFeeds.length ? 'BMKG' : 'USGS', loaded: r.status === 'fulfilled' ? r.value : undefined }))
  const answered = feeds.flatMap(({ loaded }) => (loaded ? [loaded] : []))
  if (answered.length === 0) throw (results[0] as PromiseRejectedResult).reason
  const missing = [...new Set(feeds.filter(({ loaded }) => !loaded || loaded.meta.stale).map(({ source }) => source))]

  const bmkg = feeds
    .flatMap(({ source, loaded }) => (source === 'BMKG' && loaded ? [loaded] : []))
    .sort((a, b) => Number(a.meta.stale ?? false) - Number(b.meta.stale ?? false))
  const world = (feeds[bmkgFeeds.length].loaded?.value ?? [])
    .filter((u) => u.lat >= REGION.south && u.lat <= REGION.north && u.lon >= REGION.west && u.lon <= REGION.east)
    .map((u) => ({ ...u, tsunamiRisk: missing.includes('BMKG') && u.tsunami !== undefined }))

  return new Loaded(mergeQuakes(joinBmkg(bmkg.map(({ value }) => value)), world), {
    fetchedAt: Math.max(...answered.map(({ meta }) => meta.fetchedAt ?? 0)),
    stale: answered.every(({ meta }) => meta.stale),
    missing,
    retryInSec: missing.length > 0 ? RETRY_SEC : undefined,
  })
}
