import { distressOf } from './facts.ts'
import type { Envelope } from '../lib/api'

export interface RouteAirport {
  code: string
  iata?: string
  name: string
  city: string
  country: string
  lat: number
  lon: number
}

export interface Flight {
  hex: string
  callsign?: string
  reg?: string
  type?: string
  category?: string | null
  lat: number
  lon: number
  altFt: number | null
  ground: boolean
  speedKt?: number
  track?: number | null
  vertFpm?: number
  squawk?: string
  emergency?: string
  military: boolean | null
  seen: number
  fixAt?: number
  route?: { from: RouteAirport; to: RouteAirport; stops: number }
}

export interface Aircraft {
  flight: Flight
  at: number
  heard: number
}

const LOST_MS = 90_000
const FORGET_MS = 60 * 60_000

export class AircraftBook {
  private readonly entries = new Map<string, Aircraft>()
  private readonly listeners = new Set<() => void>()
  private readonly seenEnvelopes = new WeakSet<object>()
  version = 0

  ingest(envelope: Envelope<Flight[]>, now: number): boolean {
    if (this.seenEnvelopes.has(envelope)) return false
    this.seenEnvelopes.add(envelope)
    for (const flight of envelope.items) {
      const at = flight.fixAt ?? envelope.fetchedAt - flight.seen * 1000
      const known = this.entries.get(flight.hex)
      if (known && known.at >= at) {
        known.heard = Math.max(known.heard, Math.min(now, envelope.fetchedAt + LOST_MS / 3))
        if (!known.flight.route && flight.route) known.flight = { ...known.flight, route: flight.route }
        continue
      }
      this.entries.set(flight.hex, { flight, at, heard: now })
    }
    for (const [hex, entry] of this.entries) if (now - entry.heard > FORGET_MS) this.entries.delete(hex)
    this.version++
    for (const listener of this.listeners) listener()
    return true
  }

  live(now: number): Aircraft[] {
    return [...this.entries.values()].filter((a) => now - a.heard <= LOST_MS)
  }

  get(hex: string): Aircraft | undefined {
    return this.entries.get(hex)
  }

  isLost(aircraft: Aircraft, now: number): boolean {
    return now - aircraft.heard > LOST_MS
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  snapshot = () => this.version
}

export const aircraft = new AircraftBook()

const PROP_TYPES = /^(AT[4-7]|DH8|SF34|E120|C130|A400|AN|L410|DHC|D228|D328|F27|F50|JS|SW4|B190|BE|C30J|CN35|C295|MA60|Y12|PC|TBM|C208|C212)/
const HELI_TYPES = /^(H1[2-7]|EC|AS|B06|B4[0-3]|B212|R22|R44|R66|S76|S92|AW|A1[03]9|A109|MI|UH|NH90|BK17|H60)/
const HEAVY_TYPES = /^(A3[3458]|A124|B74|B77|B78|MD11|C17$|IL|K35|C5M?$)/

export type PlaneShape = 'jet' | 'heavy' | 'prop' | 'light' | 'heli' | 'dot'

export function planeShape(flight: Pick<Flight, 'type' | 'category' | 'track'>): PlaneShape {
  if (flight.track === undefined || flight.track === null) return 'dot'
  const type = flight.type?.toUpperCase() ?? ''
  if (flight.category === 'A7' || HELI_TYPES.test(type)) return 'heli'
  if (HEAVY_TYPES.test(type)) return 'heavy'
  if (PROP_TYPES.test(type)) return 'prop'
  if (flight.category === 'A5') return 'heavy'
  if (flight.category === 'A1' || /^B/.test(flight.category ?? '')) return 'light'
  return 'jet'
}

export function planeTone(flight: Flight): 'air' | 'ground' | 'military' | 'emergency' {
  if (distressOf(flight)) return 'emergency'
  if (flight.military) return 'military'
  return flight.ground ? 'ground' : 'air'
}

export const ROLLING_KT = 3

export function movesAlong({ ground, speedKt, track }: Pick<Flight, 'ground' | 'speedKt' | 'track'>): boolean {
  return typeof track === 'number' && (speedKt ?? 0) > (ground ? ROLLING_KT : 0)
}

export function cityName(raw: string): string {
  const city = raw.replace(/-[^-]*Islands?$/i, '').trim()
  return city === 'Ujung Pandang' ? 'Makassar' : city
}

export function stillText(flight: Pick<Flight, 'ground' | 'speedKt' | 'type' | 'category'>): string | undefined {
  if (flight.speedKt === undefined || flight.speedKt > ROLLING_KT) return undefined
  if (flight.ground) return 'Standing on the ground'
  return planeShape({ ...flight, track: 0 }) === 'heli' ? 'Hovering' : 'Not moving'
}

export function servesAirport(flight: Flight, code: string): boolean {
  return flight.route?.from.code === code || flight.route?.to.code === code
}

export function routeLabel(flight: Flight): string | undefined {
  return flight.route ? `${flight.route.from.city} to ${flight.route.to.city}` : undefined
}
