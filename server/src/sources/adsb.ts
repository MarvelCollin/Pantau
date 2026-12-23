import { cached } from '../lib/cache.js'
import { fetchJson, UpstreamError } from '../lib/http.js'
import { createLimiter } from '../lib/queue.js'
import { sleep } from '../lib/time.js'

export interface ReadsbAircraft {
  hex: string
  flight?: string
  r?: string
  t?: string
  category?: string
  dbFlags?: number
  lat?: number
  lon?: number
  alt_baro?: number | 'ground'
  alt_geom?: number
  gs?: number
  track?: number
  true_heading?: number
  baro_rate?: number
  geom_rate?: number
  squawk?: string
  emergency?: string
  seen?: number
  seen_pos?: number
}

interface ReadsbResponse {
  ac?: ReadsbAircraft[]
  aircraft?: ReadsbAircraft[]
  now?: number
}

export interface AircraftPicture {
  aircraft: ReadsbAircraft[]
  sourceNow: number
  receivedAt: number
}

const RADIUS_NM = 250
const REQUEST = { timeoutMs: 6000, retry: false }
const limited = createLimiter(2)
const CELL_WAIT_MS = 10_000
const REGION_WAIT_MS = 30_000

const LOL_RATE_COOLDOWN_MS = 120_000
const LOL_ERROR_COOLDOWN_MS = 30_000
const LOL_MAX_COOLDOWN_MS = 600_000
let lolBlockedUntil = 0

function lolOpen(): boolean {
  return Date.now() >= lolBlockedUntil
}

function tripLol(error: unknown) {
  const status = error instanceof UpstreamError ? error.status : 504
  const hinted = error instanceof UpstreamError && error.retryAfterSec !== undefined ? error.retryAfterSec * 1000 : undefined
  const base = status === 429 ? LOL_RATE_COOLDOWN_MS : LOL_ERROR_COOLDOWN_MS
  const ms = Math.min(LOL_MAX_COOLDOWN_MS, Math.max(hinted ?? base, status === 429 ? LOL_ERROR_COOLDOWN_MS : 5_000))
  const until = Date.now() + ms
  if (until <= lolBlockedUntil) return
  const wasOpen = lolOpen()
  lolBlockedUntil = until
  if (wasOpen) console.warn(JSON.stringify({ event: 'adsb_lol_cooldown', status, seconds: Math.round(ms / 1000) }))
}

async function fromLol(url: string): Promise<ReadsbResponse> {
  if (!lolOpen()) throw new UpstreamError('adsb.lol', 429)
  try {
    return await fetchJson<ReadsbResponse>('adsb.lol', url, REQUEST)
  } catch (error) {
    tripLol(error)
    throw error
  }
}

const FI_GAP_MS = 1100
const FI_RETRY_MAX_MS = 3000
let fiNextAt = 0

async function fiTurn() {
  const now = Date.now()
  const at = Math.max(now, fiNextAt)
  fiNextAt = at + FI_GAP_MS
  if (at > now) await sleep(at - now)
}

async function fromFi(url: string): Promise<ReadsbResponse> {
  await fiTurn()
  try {
    return await fetchJson<ReadsbResponse>('adsb.fi', url, REQUEST)
  } catch (error) {
    if (!(error instanceof UpstreamError) || error.status !== 429) throw error
    const wait = Math.min(FI_RETRY_MAX_MS, Math.max(FI_GAP_MS, (error.retryAfterSec ?? 2) * 1000))
    fiNextAt = Math.max(fiNextAt, Date.now() + wait)
    await fiTurn()
    return fetchJson<ReadsbResponse>('adsb.fi', url, REQUEST)
  }
}

export function sourceTime(now: number | undefined, receivedAt: number): number {
  if (now === undefined || !Number.isFinite(now) || now <= 0) return receivedAt
  const ms = now < 1e11 ? now * 1000 : now
  return Math.min(ms, receivedAt)
}

function toPicture(source: string, res: ReadsbResponse): AircraftPicture {
  const aircraft = res.ac ?? res.aircraft
  if (!Array.isArray(aircraft)) throw new UpstreamError(source, 502)
  const receivedAt = Date.now()
  return { aircraft, sourceNow: sourceTime(res.now, receivedAt), receivedAt }
}

async function pictureDirect(lat: number, lon: number): Promise<AircraftPicture> {
  if (lolOpen()) {
    try {
      return toPicture('adsb.lol', await fromLol(`https://api.adsb.lol/v2/point/${lat}/${lon}/${RADIUS_NM}`))
    } catch {
      return toPicture('adsb.fi', await fromFi(fiUrl(lat, lon)))
    }
  }
  return toPicture('adsb.fi', await fromFi(fiUrl(lat, lon)))
}

function fiUrl(lat: number, lon: number): string {
  return `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${RADIUS_NM}`
}

export function loadPicture(lat: number, lon: number, urgent: boolean): Promise<AircraftPicture> {
  return limited(() => pictureDirect(lat, lon), { urgent, maxWaitMs: urgent ? CELL_WAIT_MS : REGION_WAIT_MS })
}

export async function militaryHexes(): Promise<Set<string> | null> {
  try {
    const { entry } = await cached('flights:mil', { ttl: 120, swr: 600, sie: 3600 }, async () => {
      const { aircraft } = toPicture('adsb.lol', await fromLol('https://api.adsb.lol/v2/mil'))
      if (aircraft.length === 0) throw new UpstreamError('adsb.lol', 502)
      return aircraft.map((a) => a.hex)
    })
    return new Set(entry.value)
  } catch {
    return null
  }
}
