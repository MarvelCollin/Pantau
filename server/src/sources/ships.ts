import { UpstreamError, round } from '../lib/http.js'

export interface Ship {
  mmsi: number
  name?: string
  lat: number
  lon: number
  speed: number | null
  course: number | null
  heading: number | null
  sog?: number
  cog?: number
  status?: number
  shipType?: number
  destination?: string
  callsign?: string
  fixAt: number
  time: number
}

export interface AisMessage {
  MessageType: string
  MetaData: { MMSI: number; ShipName?: string; latitude: number; longitude: number; time_utc: string }
  Message: Record<string, Record<string, unknown>>
}

export interface AisFeed {
  url: string
  key: string
  source: string
}

export const SHIP_KEEP_MS = 45 * 60_000
export const SHIP_POLICY = { ttl: 120, swr: 360, sie: SHIP_KEEP_MS / 1000 }

const DEFAULT_FEED = 'wss://stream.aisstream.io/v0/stream'
const LISTEN_MS = 25_000
const MAX_SHIPS = 6000
const BOXES = [
  [
    [-12, 94],
    [8, 142],
  ],
]
const SPEED_UNKNOWN = 102.3
const STATUS_UNKNOWN = 15

export function aisFeed(env: NodeJS.ProcessEnv = process.env): AisFeed | null {
  const key = env.AIS_STREAM_KEY || env.AISSTREAM_KEY
  if (!key) return null
  const url = env.AIS_STREAM_URL || DEFAULT_FEED
  return { url, key, source: new URL(url).hostname.replace(/^stream\./, '') }
}

function inRange(value: unknown, min: number, below: number): number | null {
  return typeof value === 'number' && value >= min && value < below ? value : null
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() || undefined : undefined
}

function messageTime(raw: string, now: number): number {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(\.\d{1,3})?/.exec(raw)
  const time = m ? Date.parse(`${m[1]}T${m[2]}${m[3] ?? ''}Z`) : NaN
  return Number.isFinite(time) ? Math.min(time, now) : now
}

export function applyMessage(fleet: Map<number, Ship>, msg: AisMessage, now: number): boolean {
  const meta = msg.MetaData
  if (!meta || !Number.isInteger(meta.MMSI) || meta.MMSI <= 0) return false
  const lat = inRange(meta.latitude, -90, 90.0001)
  const lon = inRange(meta.longitude, -180, 180.0001)
  if (lat === null || lon === null || (lat === 0 && lon === 0)) return false

  const prev = fleet.get(meta.MMSI)
  const body = msg.Message?.[msg.MessageType] ?? {}
  const at = messageTime(meta.time_utc ?? '', now)
  const name = meta.ShipName?.trim() || prev?.name
  const position = { lat: round(lat, 5), lon: round(lon, 5), fixAt: at, time: at }

  if (msg.MessageType === 'ShipStaticData') {
    fleet.set(meta.MMSI, {
      ...position,
      speed: null,
      course: null,
      heading: null,
      ...prev,
      mmsi: meta.MMSI,
      name,
      shipType: inRange(body.Type, 1, 256) ?? prev?.shipType,
      destination: text(body.Destination) ?? prev?.destination,
      callsign: text(body.CallSign) ?? prev?.callsign,
    })
    return true
  }

  if (prev && prev.fixAt > at) return true
  const speed = inRange(body.Sog, 0, SPEED_UNKNOWN)
  const course = inRange(body.Cog, 0, 360)
  const status = inRange(body.NavigationalStatus, 0, STATUS_UNKNOWN)
  fleet.set(meta.MMSI, {
    ...prev,
    ...position,
    mmsi: meta.MMSI,
    name,
    speed,
    course,
    heading: inRange(body.TrueHeading, 0, 360),
    sog: speed ?? undefined,
    cog: course ?? undefined,
    status: status ?? undefined,
  })
  return true
}

export function collect(feed: AisFeed, fleet: Map<number, Ship>, listenMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let received = 0
    let settled = false
    const ws = new WebSocket(feed.url)
    ws.binaryType = 'arraybuffer'
    const finish = (status: number) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close()
      if (received === 0) reject(new UpstreamError(feed.source, status))
      else resolve()
    }
    const timer = setTimeout(() => finish(504), listenMs)
    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          APIKey: feed.key,
          BoundingBoxes: BOXES,
          FilterMessageTypes: ['PositionReport', 'StandardClassBPositionReport', 'ShipStaticData'],
        }),
      )
    })
    ws.addEventListener('message', (event) => {
      if (settled) return
      try {
        const data: unknown = event.data
        const raw = data instanceof ArrayBuffer ? new TextDecoder().decode(data) : String(data)
        const msg = JSON.parse(raw) as AisMessage & { error?: string }
        if (msg.error) return finish(401)
        if (applyMessage(fleet, msg, Date.now())) received++
      } catch {
        return
      }
    })
    ws.addEventListener('error', () => finish(502))
    ws.addEventListener('close', () => finish(502))
  })
}

const fleet = new Map<number, Ship>()

export async function loadShips(feed: AisFeed): Promise<Ship[]> {
  await collect(feed, fleet, LISTEN_MS)
  const cutoff = Date.now() - SHIP_KEEP_MS
  const ships = [...fleet.values()].sort((a, b) => b.fixAt - a.fixAt)
  ships.forEach((ship, i) => {
    if (i >= MAX_SHIPS || ship.fixAt < cutoff) fleet.delete(ship.mmsi)
  })
  return [...fleet.values()].sort((a, b) => b.fixAt - a.fixAt)
}
