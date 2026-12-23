import { AIRLINES } from '../layers/airlines.ts'
import type { LayerId } from '../layers/registry'
import { bestScore, fold, matchScore } from '../lib/match.ts'
import { layerWords } from './words.ts'

const FILLERS = new Set('a an and any are at current currently dari di from in is it ke look me near now of on over right show that the there this to today tomorrow what where whats wheres yang ada apa apakah besok dekat lihat mana sekarang hari ini saat'.split(' '))
const KIND_OF_PLACE = /^(?:kota|kabupaten|kab|provinsi|pulau|city of|island of)\s+/
const ROUTE = /^(?:(?:flights?|fly|flying|pesawat|penerbangan|terbang|rute|route)\s+)?(?:(?:from|dari)\s+)?(.+?)\s+(?:ke|to)\s+(.+)$/

export function meaningful(q: string): string[] {
  return fold(q)
    .split(' ')
    .filter((word) => !FILLERS.has(word))
}

export const topicNames: Partial<Record<LayerId, string>> = { weather: 'Weather', air: 'Air quality', smoke: 'Smoke and air', cameras: 'Road cameras', karhutla: 'Forest fires', reports: 'Citizen reports', quakes: 'Earthquakes', volcanoes: 'Volcanoes', flights: 'Flights', ships: 'Ships' }

export function topicOf(words: string): LayerId | undefined {
  const known = Object.entries(layerWords).find(([id, list]) => list.includes(words) || (!!words && meaningful(topicNames[id as LayerId] ?? '').join(' ') === words))
  return known?.[0] as LayerId | undefined
}

export function splitTopic(q: string): { layer?: LayerId; rest: string } {
  const words = meaningful(q)
  return { layer: words.map(topicOf).find((id) => id !== undefined), rest: words.filter((word) => !topicOf(word)).join(' ') }
}

export function layerScores(q: string, labels: Record<LayerId, string>): [LayerId, number][] {
  const scores = Object.entries(layerWords).map(([id, words]): [LayerId, number] => [id as LayerId, Math.max(bestScore(q, words), matchScore(q, labels[id as LayerId]))])
  const enough = scores.some(([, score]) => score >= 80) ? 80 : 50
  return scores.filter(([, score]) => score >= enough)
}

export function placeScore(q: string, names: string[]): number {
  return Math.max(bestScore(q, names), bestScore(fold(q).replace(KIND_OF_PLACE, ''), names))
}

function withoutFlightWords(q: string): string[] {
  return meaningful(q).filter((word) => topicOf(word) !== 'flights')
}

export interface Ends {
  from: string
  to: string
  sure: boolean
}

export function routeEnds(q: string): Ends[] {
  const said = ROUTE.exec(fold(q))
  if (said) {
    const [from, to] = [said[1], said[2]].map((end) => meaningful(end).join(' ') || end)
    return [{ from, to, sure: true }]
  }
  const words = withoutFlightWords(q)
  return words.slice(1).map((_, i) => ({ from: words.slice(0, i + 1).join(' '), to: words.slice(i + 1).join(' '), sure: false }))
}

export function spokenFlight(q: string): string[] {
  const words = withoutFlightWords(q)
  const digits = words.pop() ?? ''
  const name = words.join(' ')
  if (!name || !/^\d{1,4}[a-z]?$/.test(digits)) return []
  const found = Object.entries(AIRLINES)
    .map(([icao, airline]) => ({ iata: airline.iata, score: [icao, airline.iata].some((code) => code.toLowerCase() === name) ? 101 : matchScore(name, airline.name) }))
    .filter(({ score }) => score >= 80)
    .sort((a, b) => b.score - a.score)
  return [...new Set(found.map(({ iata }) => `${iata} ${digits.toUpperCase()}`))]
}
