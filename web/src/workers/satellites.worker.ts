import { json2satrec, propagate, gstime, eciToGeodetic, degreesLat, degreesLong, type OMMJsonObject, type SatRec } from 'satellite.js'

export interface SatPosition {
  id: string
  lat: number
  lon: number
  altKm: number
  speedKms: number
}

export interface PathPoint {
  t: number
  lon: number
  lat: number
}

export type WorkerIn = { type: 'load'; omm: OMMJsonObject[] } | { type: 'tick'; time: number } | { type: 'track'; id: string; time: number }

export type WorkerOut = { type: 'positions'; time: number; items: SatPosition[] } | { type: 'track'; id: string; points: PathPoint[] }

const BEFORE_MIN = 45
const AFTER_MIN = 105

const sats: { id: string; rec: SatRec }[] = []

function position(rec: SatRec, date: Date) {
  const pv = propagate(rec, date)
  if (!pv || typeof pv.position === 'boolean' || !pv.position) return null
  const geo = eciToGeodetic(pv.position, gstime(date))
  const v = pv.velocity && typeof pv.velocity !== 'boolean' ? pv.velocity : { x: 0, y: 0, z: 0 }
  const lat = degreesLat(geo.latitude)
  const lon = degreesLong(geo.longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return { lat, lon, altKm: geo.height, speedKms: Math.hypot(v.x, v.y, v.z) }
}

const ctx = self as unknown as { onmessage: (e: MessageEvent<WorkerIn>) => void; postMessage: (m: WorkerOut) => void }

ctx.onmessage = (e) => {
  const msg = e.data
  if (msg.type === 'load') {
    sats.length = 0
    for (const o of msg.omm) {
      try {
        sats.push({ id: String(o.NORAD_CAT_ID), rec: json2satrec(o) })
      } catch {
        continue
      }
    }
    return
  }
  if (msg.type === 'tick') {
    const date = new Date(msg.time)
    const items: SatPosition[] = []
    for (const s of sats) {
      const p = position(s.rec, date)
      if (p) items.push({ id: s.id, ...p })
    }
    ctx.postMessage({ type: 'positions', time: msg.time, items })
    return
  }
  const sat = sats.find((s) => s.id === msg.id)
  if (!sat) return
  const points: PathPoint[] = []
  for (let m = -BEFORE_MIN; m <= AFTER_MIN; m++) {
    const t = msg.time + m * 60_000
    const p = position(sat.rec, new Date(t))
    if (p) points.push({ t, lon: p.lon, lat: p.lat })
  }
  ctx.postMessage({ type: 'track', id: msg.id, points })
}
