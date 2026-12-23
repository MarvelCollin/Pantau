import { waitUntil } from '@vercel/functions'
import { createCache } from '../lib/cache.js'
import { fetchText, round, UpstreamError } from '../lib/http.js'
import { settledWithin } from '../lib/time.js'
import { chooseLeg, type Movement } from './legs.js'

export interface Airport {
  code: string
  iata?: string
  name: string
  city: string
  country: string
  lat: number
  lon: number
}

export interface FlightRoute {
  from: Airport
  to: Airport
  stops: number
}

const BASE = 'https://raw.githubusercontent.com/vradarserver/standing-data/main'
const routeCache = createCache(300)

async function standingData(source: string, path: string): Promise<string> {
  try {
    return await fetchText(source, `${BASE}/${path}`, { timeoutMs: 8000 })
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 404) return ''
    throw error
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    if (!line) continue
    const cells: string[] = []
    let cur = ''
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"'
          i++
        } else if (ch === '"') quoted = false
        else cur += ch
      } else if (ch === '"') quoted = true
      else if (ch === ',') {
        cells.push(cur)
        cur = ''
      } else cur += ch
    }
    cells.push(cur)
    rows.push(cells)
  }
  return rows
}

async function airlineRoutes(code: string): Promise<Record<string, string[]>> {
  const { entry } = await routeCache(`routes:${code}`, { ttl: 86400, swr: 6 * 86400, sie: 14 * 86400 }, async () => {
    const text = await standingData('Routes', `routes/schema-01/${code[0]}/${code}-all.csv`)
    const out: Record<string, string[]> = {}
    for (const row of parseCsv(text).slice(1)) {
      const [callsign, , , , airports] = row
      if (callsign && airports) out[callsign] = airports.split('-')
    }
    return out
  })
  return entry.value
}

async function airportFile(prefix: string): Promise<Record<string, Airport>> {
  const { entry } = await routeCache(`airports:${prefix}`, { ttl: 7 * 86400, swr: 7 * 86400, sie: 30 * 86400 }, async () => {
    const text = await standingData('Airports', `airports/schema-01/${prefix[0]}/${prefix}.csv`)
    const out: Record<string, Airport> = {}
    for (const row of parseCsv(text).slice(1)) {
      const [code, name, icao, iata, city, country, lat, lon] = row
      if (!icao || icao.length !== 4) continue
      out[icao] = {
        code: icao,
        iata: iata || undefined,
        name,
        city: cleanCity(city || name),
        country,
        lat: round(Number(lat), 3),
        lon: round(Number(lon), 3),
      }
      if (code !== icao && code.length === 4) out[code] = out[icao]
    }
    return out
  })
  return entry.value
}

const CITY_ALIASES: Record<string, string> = {
  'Ujung Pandang': 'Makassar',
  'Temon district': 'Yogyakarta',
  Sukarata: 'Solo',
  'Kuala Namu': 'Medan',
  'Tangerang': 'Jakarta',
  'Kotamadya Balikpapan': 'Balikpapan',
  'Tuban': 'Denpasar',
}

function cleanCity(value: string): string {
  const cleaned = cleanName(value)
  return CITY_ALIASES[cleaned] ?? cleaned
}

function cleanName(value: string): string {
  return value
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/-[^-]*Islands?$/i, '')
    .replace(/\s+Island$/i, '')
    .replace(/^Kotamadya\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

interface Enrichable extends Movement {
  callsign?: string
  route?: FlightRoute
}

type Lookup<T> = Map<string, Record<string, T>>

async function loadAll<T>(keys: Iterable<string>, load: (key: string) => Promise<Record<string, T>>): Promise<Lookup<T>> {
  const found: Lookup<T> = new Map()
  await Promise.all(
    [...keys].map(async (key) => {
      try {
        found.set(key, await load(key))
      } catch {
        found.set(key, {})
      }
    }),
  )
  return found
}

async function findStops(flights: Enrichable[]): Promise<Map<string, Airport[]>> {
  const airlines = new Set<string>()
  for (const f of flights) if (f.callsign && /^[A-Z]{3}\d/.test(f.callsign)) airlines.add(f.callsign.slice(0, 3))
  const routes = await loadAll(airlines, airlineRoutes)

  const codes = new Map<string, string[]>()
  const prefixes = new Set<string>()
  for (const { callsign } of flights) {
    const list = callsign ? routes.get(callsign.slice(0, 3))?.[callsign] : undefined
    if (!callsign || !list || list.length < 2) continue
    codes.set(callsign, list)
    for (const c of list) if (c.length === 4) prefixes.add(c.slice(0, 2))
  }
  const airports = await loadAll(prefixes, airportFile)

  const stops = new Map<string, Airport[]>()
  for (const [callsign, list] of codes) {
    const known = list.map((c) => airports.get(c.slice(0, 2))?.[c]).filter((a): a is Airport => a !== undefined)
    if (known.length === list.length) stops.set(callsign, known)
  }
  return stops
}

export function withRoute<T extends Enrichable>(flight: T, stops: Airport[] | undefined): T {
  const leg = stops ? chooseLeg(stops, flight) : null
  if (!stops || leg === null) return flight
  return { ...flight, route: { from: stops[leg], to: stops[leg + 1], stops: stops.length - 2 } }
}

export async function attachRoutes<T extends Enrichable>(flights: T[], budgetMs: number): Promise<T[]> {
  const search = findStops(flights)
  waitUntil(search)
  if (!(await settledWithin(search, budgetMs))) return flights
  const stops = await search
  return flights.map((f) => withRoute(f, f.callsign ? stops.get(f.callsign) : undefined))
}
