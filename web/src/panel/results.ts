import { aircraft, planeShape, planeTone, servesAirport, type Flight, type RouteAirport } from '../layers/aircraft'
import { plainPlace } from '../lib/place'
import { AIRLINES, airlineName, flightNumber } from '../layers/airlines'
import type { Camera } from '../layers/cameras'
import { lookOf, type Look } from '../layers/looks'
import { quakeTraits, type Quake } from '../layers/quakes'
import { layerInfo, layers, type LayerId } from '../layers/registry'
import { reportNames, type Report } from '../layers/reports'
import { satelliteName } from '../layers/satelliteList'
import type { Ship } from '../layers/ships'
import { shipTraits } from '../layers/shipState'
import { viewFor } from '../layers/views'
import type { Volcano } from '../layers/volcanoes'
import type { Envelope } from '../lib/api'
import { formatAgo, niceName, plural } from '../lib/format'
import { bestScore, fold, matchScore } from '../lib/match'
import { queryClient } from '../lib/query'
import { towns } from '../map/overview'
import type { AirportFilter } from '../state/store'
import { layerScores, meaningful, placeScore, routeEnds, splitTopic, spokenFlight, topicNames, topicOf } from './understand'
import { airports as homeAirports, airportWords, districts, placeWords, regions } from './words'

export type Target =
  | { kind: 'item'; layer: LayerId; id: string }
  | { kind: 'place'; lat: number; lon: number; zoom: number }
  | { kind: 'layer'; layer: LayerId }
  | { kind: 'layerAt'; layer: LayerId; lat: number; lon: number; zoom: number }
  | { kind: 'airport'; filter: AirportFilter; lat: number; lon: number }

export interface Result {
  key: string
  layer: LayerId | null
  look?: Look
  label: string
  hint: string
  score: number
  target: Target
}

const LIMIT = 12
const PER_KIND = 5
const MOST_WORDS = 8
export const LONGEST_SEARCH = 80

function cached<T>(key: string): T[] {
  const data = queryClient.getQueryData<Envelope<T[]>>([key])
  return Array.isArray(data?.items) ? data.items : []
}

export type FeedState = 'ready' | 'loading' | 'failed'

export function flightFeed(): FeedState {
  const state = queryClient.getQueryState(['flights', 'overview'])
  if (state?.data !== undefined) return 'ready'
  return state?.status === 'error' || state?.fetchStatus === 'paused' || (state?.fetchFailureCount ?? 0) > 0 ? 'failed' : 'loading'
}

const noFlights: Record<FeedState, string> = {
  ready: 'None heard near Indonesia right now',
  loading: 'Looking for its flights',
  failed: 'Flights cannot be loaded right now',
}

export function missingFlight(number: string, feed: FeedState): string {
  if (feed === 'loading') return `Looking for ${number}.`
  if (feed === 'failed') return `Flights cannot be loaded right now, so ${number} cannot be looked up.`
  return `${number} is not heard near Indonesia right now. It may be on the ground or out of reach.`
}

const labels = Object.fromEntries(layers.map((l) => [l.id, l.label])) as Record<LayerId, string>

function layerResults(q: string): Result[] {
  return layerScores(q, labels).map(([layer, score]) => ({ key: `layer-${layer}`, layer, label: `Show ${labels[layer].toLowerCase()}`, hint: layerInfo(layer).hint, score: score + 6, target: { kind: 'layer', layer } }))
}

function placeResults(q: string): Result[] {
  const out: Result[] = []
  for (const [list, bonus] of [[regions, 3], [districts, 0]] as const)
    for (const [name, what, lon, lat, zoom] of list) {
      const score = placeScore(q, [name, ...(placeWords[name] ?? [])])
      if (score) out.push({ key: `region-${name}`, layer: null, label: name, hint: what, score: score + bonus, target: { kind: 'place', lat, lon, zoom } })
    }
  for (const [name, region, lon, lat] of towns) {
    const score = Math.max(placeScore(q, [name, ...(placeWords[name] ?? [])]), matchScore(q, region) * 0.6)
    if (score) out.push({ key: `town-${name}`, layer: null, label: name, hint: region === name ? 'City' : region, score: score + 2, target: { kind: 'place', lat, lon, zoom: 10 } })
  }
  return out
}

function topicIn(words: string[]): Result[] {
  for (let cut = words.length - 1; cut > 0; cut--) {
    const halves = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]
    for (const [topic, where] of [halves, [...halves].reverse()]) {
      const layer = topicOf(topic)
      const name = layer && topicNames[layer]
      if (!name) continue
      const place = placeResults(where).sort((a, b) => b.score - a.score)[0]
      if (!place || place.score < 80 || place.target.kind !== 'place') continue
      const { lat, lon, zoom } = place.target
      const target: Target = layer === 'weather' ? place.target : { kind: 'layerAt', layer, lat, lon, zoom: Math.min(zoom, 9) }
      return [{ key: `topic-${layer}-${place.key}`, layer, label: `${name} in ${place.label}`, hint: place.hint, score: 97, target }]
    }
  }
  return []
}

function topicResults(q: string): Result[] {
  const words = fold(q).split(' ')
  if (words.length < 2) return []
  const kept = meaningful(q)
  const placed = topicIn(words)
  if (placed.length > 0) return placed
  const again = kept.length < words.length ? topicIn(kept) : []
  if (again.length > 0) return again
  const { layer } = splitTopic(q)
  return layer ? [{ key: `layer-${layer}`, layer, label: `Show ${layerInfo(layer).label.toLowerCase()}`, hint: layerInfo(layer).hint, score: 45, target: { kind: 'layer', layer } }] : []
}

function namedResults(q: string): Result[] {
  const { layer, rest } = splitTopic(q)
  if (!layer || fold(rest).length < 2) return []
  if (layer === 'volcanoes') return volcanoResults(rest).filter((r) => r.score >= 80)
  if (layer === 'quakes') return quakeResults(rest).filter((r) => r.score >= 50).map((r) => ({ ...r, score: 96 }))
  if (layer !== 'flights') return []
  const flights = liveFlights()
  const airport = airportNamed(rest, knownAirports(flights))
  return airport ? [airportResult(airport, flights, 98)] : []
}

function volcanoResults(q: string): Result[] {
  return cached<Volcano>('volcanoes').flatMap((v) => {
    const score = bestScore(q, [v.name, `gunung ${v.name}`, `mount ${v.name}`, `mt ${v.name}`, `gn ${v.name}`])
    return score ? [{ key: `volcano-${v.code}`, layer: 'volcanoes' as const, look: lookOf('volcanoes', { level: v.level }), label: v.name, hint: `Volcano, level ${v.level} of 4, ${plainPlace(v.province)}`, score: score + 4, target: { kind: 'item' as const, layer: 'volcanoes' as const, id: v.code } }] : []
  })
}

function quakeResults(q: string): Result[] {
  const magnitude = /^m?\s*(\d(?:[.,]\d)?)$/i.exec(q.trim())?.[1].replace(',', '.')
  return cached<Quake>('quakes').flatMap((e) => {
    const mag = e.mag.toFixed(1)
    const score = magnitude ? (mag.startsWith(magnitude) ? 80 : 0) : bestScore(q, [e.place, e.felt]) * 0.7
    return score ? [{ key: `quake-${e.id}`, layer: 'quakes' as const, look: lookOf('quakes', quakeTraits(e)), label: `M ${mag}, ${plainPlace(e.place)}`, hint: `Earthquake, ${formatAgo(e.time)}`, score, target: { kind: 'item' as const, layer: 'quakes' as const, id: e.id } }] : []
  })
}

function cameraResults(q: string): Result[] {
  return cached<Camera>('cameras').flatMap((c) => {
    const score = Math.max(matchScore(q, c.name), matchScore(q, c.area) * 0.7) * (c.online ? 0.95 : 0.6)
    return score
      ? [{ key: `camera-${c.id}`, layer: 'cameras' as const, look: lookOf('cameras', { state: c.online ? 'on' : 'off' }), label: niceName(c.name), hint: `Road camera, ${c.area ?? c.source}${c.online ? '' : ', offline'}`, score, target: { kind: 'item' as const, layer: 'cameras' as const, id: c.id } }]
      : []
  })
}

function reportResults(q: string): Result[] {
  return cached<Report>('reports').flatMap((r) => {
    const name = reportNames[r.type] ?? r.type
    const score = Math.max(matchScore(q, r.city), matchScore(q, r.city ? `${name} ${r.city}` : undefined)) * 0.75
    return score ? [{ key: `report-${r.id}`, layer: 'reports' as const, look: lookOf('reports', { type: r.type }), label: `${name} in ${niceName(r.city ?? '')}`, hint: `Citizen report, ${formatAgo(r.time)}`, score, target: { kind: 'item' as const, layer: 'reports' as const, id: r.id } }] : []
  })
}

function shipResults(q: string): Result[] {
  return cached<Ship>('ships').flatMap((s) => {
    const score = Math.max(matchScore(q, s.name), String(s.mmsi) === q.trim() ? 100 : 0) * 0.9
    return score ? [{ key: `ship-${s.mmsi}`, layer: 'ships' as const, look: lookOf('ships', shipTraits(s)), label: s.name?.trim() || `Ship ${s.mmsi}`, hint: 'Ship', score, target: { kind: 'item' as const, layer: 'ships' as const, id: String(s.mmsi) } }] : []
  })
}

const stationWords = [
  { id: '25544', words: ['iss', 'space station', 'stasiun luar angkasa'] },
  { id: '48274', words: ['tiangong', 'css', 'chinese space station'] },
  { id: '20580', words: ['hubble', 'hst'] },
]

function satelliteResults(q: string): Result[] {
  return stationWords.flatMap(({ id, words }) => {
    const name = satelliteName({ NORAD_CAT_ID: id, OBJECT_NAME: '' })
    const score = bestScore(q, [name, ...words])
    return score ? [{ key: `satellite-${id}`, layer: 'satellites' as const, label: name, hint: 'Satellite', score, target: { kind: 'item' as const, layer: 'satellites' as const, id } }] : []
  })
}

function airportScore(q: string, a: RouteAirport): number {
  const code = fold(q).replace(/^(bandara|airport|bandar udara)\s+/, '')
  if (a.iata?.toLowerCase() === code || a.code.toLowerCase() === code) return 98
  return bestScore(code, [a.city, a.name, ...(airportWords[a.iata ?? ''] ?? [])])
}

function airportResult(airport: RouteAirport, flights: Flight[], score: number): Result {
  const count = flights.filter((f) => servesAirport(f, airport.code)).length
  const code = airport.iata ?? airport.code
  return {
    key: `airport-${airport.code}`,
    layer: 'flights',
    label: `Flights to or from ${airport.city}`,
    hint: `${count > 0 ? `${plural(count, 'plane')} now` : flightFeed() === 'ready' ? 'No planes in the air now' : noFlights[flightFeed()]}, ${airport.name} (${code})`,
    score,
    target: { kind: 'airport', filter: { code: airport.code, label: `${airport.city} (${code})` }, lat: airport.lat, lon: airport.lon },
  }
}

function liveFlights(): Flight[] {
  return aircraft.live(Date.now()).map((a) => a.flight)
}

function knownAirports(flights: Flight[]): RouteAirport[] {
  const home = homeAirports.map(([iata, code, city, name, lon, lat]): RouteAirport => ({ iata, code, city, name, lon, lat, country: 'ID' }))
  return [...home, ...flights.flatMap((f) => (f.route ? [f.route.from, f.route.to] : []))]
}

function airportNamed(q: string, known: RouteAirport[], least = 76): RouteAirport | undefined {
  const [best] = known.map((airport) => ({ airport, score: airportScore(q, airport) })).sort((a, b) => b.score - a.score)
  return best && best.score >= least ? best.airport : undefined
}

function sameCity(a: RouteAirport, b: RouteAirport): boolean {
  return a.code === b.code || a.city === b.city
}

function routeResults(q: string): Result[] {
  const flights = liveFlights()
  const known = knownAirports(flights)
  for (const ends of routeEnds(q)) {
    const [from, to] = [ends.from, ends.to].map((end) => airportNamed(end, known, ends.sure ? 76 : 98))
    if (!from || !to || sameCity(from, to)) continue
    const planes = flights
      .filter((f) => f.route && sameCity(f.route.from, from) && sameCity(f.route.to, to))
      .slice(0, PER_KIND)
      .map((f): Result => ({ key: `flight-${f.hex}`, layer: 'flights', look: planeLook(f), label: [flightNumber(f.callsign) ?? f.callsign ?? f.hex.toUpperCase(), routeText(f)].join(', '), hint: (f.callsign && airlineName(f.callsign)) || 'Aircraft', score: 99, target: { kind: 'item', layer: 'flights', id: f.hex } }))
    return [...planes, airportResult(to, flights, 97), airportResult(from, flights, 96)]
  }
  return []
}

function flightResults(q: string): Result[] {
  const out: Result[] = []
  const compact = fold(q).replaceAll(' ', '')
  const carrier = Object.values(AIRLINES).some((a) => a.iata.toLowerCase() === compact)
  const airports = new Map<string, { airport: RouteAirport; score: number }>()
  const flights = liveFlights()
  const spoken = spokenFlight(q)
  for (const f of flights) {
    const number = flightNumber(f.callsign)
    const airline = f.callsign ? airlineName(f.callsign) : undefined
    for (const a of f.route ? [f.route.from, f.route.to] : []) {
      const score = airportScore(q, a)
      if (score) airports.set(a.code, { airport: a, score })
    }
    const codes = [number, f.callsign, f.reg, f.hex].map((c) => c?.toLowerCase().replace(/[^a-z0-9]/g, ''))
    const exact = codes.some((c) => c === compact) || (!!number && spoken.includes(number))
    const start = compact.length >= 2 && codes.slice(0, 3).some((c) => c?.startsWith(compact))
    const score = exact ? 100 : carrier && compact.length === 2 && number?.toLowerCase().startsWith(compact) ? 98 : start ? 84 : matchScore(q, airline) * 0.8
    if (score) out.push({ key: `flight-${f.hex}`, layer: 'flights', look: planeLook(f), label: [number ?? f.callsign ?? f.reg ?? f.hex.toUpperCase(), routeText(f)].filter(Boolean).join(', '), hint: airline ?? 'Aircraft', score, target: { kind: 'item', layer: 'flights', id: f.hex } })
  }
  for (const [iata, code, city, name, lon, lat] of homeAirports) {
    if ([...airports.values()].some((a) => a.airport.iata === iata)) continue
    const airport: RouteAirport = { iata, code, city, name, lon, lat, country: 'ID' }
    const score = airportScore(q, airport)
    if (score) airports.set(code, { airport, score })
  }
  const best = [...airports.values()].sort((a, b) => b.score - a.score).slice(0, 2)
  for (const { airport, score } of best) out.push(airportResult(airport, flights, score - 4))
  if (!out.some((r) => r.target.kind === 'item'))
    for (const a of Object.values(AIRLINES)) {
      const score = Math.max(matchScore(q, a.name), a.iata.toLowerCase() === compact ? 90 : 0)
      if (score >= 80) out.push({ key: `airline-${a.iata}`, layer: 'flights', label: a.name, hint: noFlights[flightFeed()], score: score * 0.8, target: { kind: 'layer', layer: 'flights' } })
    }
  return out
}

function planeLook(f: Flight): Look {
  return lookOf('flights', { shape: planeShape(f), tone: planeTone(f) })
}

function routeText(f: Flight): string {
  return f.route ? `${f.route.from.city} to ${f.route.to.city}` : ''
}

function top(list: Result[], count = PER_KIND): Result[] {
  return list.sort((a, b) => b.score - a.score).slice(0, count)
}

export function localResults(text: string): Result[] {
  const q = text.trim().slice(0, LONGEST_SEARCH).split(/\s+/).slice(0, MOST_WORDS).join(' ')
  if (fold(q).length < 2) return []
  const found = [layerResults, routeResults, namedResults, topicResults, placeResults, volcanoResults, flightResults, quakeResults, reportResults, cameraResults, shipResults, satelliteResults]
    .flatMap((find) => top(find(q)))
    .sort((a, b) => b.score - a.score)
    .filter((r, i, all) => all.findIndex((o) => o.key === r.key || (o.label === r.label && o.hint === r.hint)) === i)
  const best = Math.max(0, ...found.map((r) => r.score))
  return found
    .filter((r) => r.target.kind !== 'place' || r.score >= 56 || best < 88)
    .slice(0, LIMIT)
}

export interface GeoHit {
  id: number
  name: string
  latitude: number
  longitude: number
  country?: string
  admin1?: string
  admin2?: string
  population?: number
}

export function geoResults(hits: GeoHit[], known: Result[]): Result[] {
  const taken = known.flatMap((r) => (r.target.kind === 'place' ? [r.target] : []))
  return hits
    .filter((h) => !taken.some((t) => Math.abs(t.lat - h.latitude) < 0.15 && Math.abs(t.lon - h.longitude) < 0.15))
    .map((h) => ({
      key: `geo-${h.id}`,
      layer: null,
      label: h.name,
      hint: [plainPlace(h.admin2), plainPlace(h.admin1), h.country === 'Indonesia' ? undefined : h.country].filter((p, i, all) => p && all.indexOf(p) === i && p !== h.name).join(', ') || 'Place',
      score: 40,
      target: { kind: 'place' as const, lat: h.latitude, lon: h.longitude, zoom: 11 },
    }))
    .filter((r, i, all) => ![...known, ...all.slice(0, i)].some((o) => o.label === r.label && o.hint === r.hint))
    .slice(0, 5)
}

export function viewLayers(layer: LayerId): LayerId[] {
  const view = viewFor(layer)
  return view.layers.includes(layer) ? view.layers : [layer]
}
