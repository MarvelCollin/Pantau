import type { AirStation } from '../layers/air'
import type { Flight } from '../layers/aircraft'
import type { ProvinceFires } from '../layers/hotspots'
import type { Quake } from '../layers/quakes'
import type { LayerId } from '../layers/registry'
import type { Report } from '../layers/reports'
import type { Volcano } from '../layers/volcanoes'
import { distanceKm } from '../lib/geo.ts'
import { distressOf, hotspotKey, isTsunamiRisk, reportPlace } from '../layers/facts.ts'
import { ISPU_TOP, isDoubtful } from '../layers/doubt.ts'
import { feltGroups, plainPlace } from '../lib/place.ts'
import { formatAgo, formatNumber, niceName, plural } from '../lib/format.ts'

export interface Story {
  key: string
  layer: LayerId
  id: string
  weight: number
  title: string
  sub: string
  spoken?: string
  figure?: string
  tone?: string
}

export interface NewsInput {
  now: number
  quakes?: Quake[]
  officialDown?: boolean
  volcanoes?: Volcano[]
  fires?: ProvinceFires[]
  air?: AirStation[]
  reports?: Report[]
  emergencies?: Flight[]
}

const HOUR = 3600_000
const DAY = 24 * HOUR
const BIG_QUAKE = 6.5
const FRESH_HOURS = 6
const STRONG_SHAKING = 5
const DAMAGING_SHAKING = 6
const REPEAT_COST = 13
export const URGENT = 110
const FIRE_FLOOR = 10
const REPORT_WINDOW = 12 * HOUR

const levelNames: Record<Volcano['level'], string> = { 1: 'Normal', 2: 'Waspada', 3: 'Siaga', 4: 'Awas' }

const airWords: Record<string, string> = { moderate: 'moderate', unhealthy: 'unhealthy', very_unhealthy: 'very unhealthy', hazardous: 'hazardous' }

function inRegion(q: Quake): boolean {
  return q.lat > -13 && q.lat < 8 && q.lon > 94 && q.lon < 142
}

function isUnreported(q: Quake, official: Quake[], officialDown: boolean): boolean {
  if (!inRegion(q) || (!officialDown && q.mag < 5.5)) return false
  return !official.some((o) => Math.abs(o.time - q.time) < 3 * 60_000 && distanceKm([o.lon, o.lat], [q.lon, q.lat]) < 300)
}

function shaking(q: Quake): number {
  return feltGroups(q.felt)[0]?.high ?? 0
}

function feltLife(q: Quake): number {
  if (!q.felt) return 0
  if (shaking(q) >= DAMAGING_SHAKING) return 3 * DAY
  return shaking(q) >= STRONG_SHAKING ? DAY : 12 * HOUR
}

function quakeLife(q: Quake, risk: boolean): number {
  const bySize = q.mag >= BIG_QUAKE ? 7 * DAY : q.mag >= 5 || risk ? DAY : 0
  return Math.max(bySize, feltLife(q))
}

function quakeWeight(q: Quake, hours: number): number {
  const usual = 34 + q.mag * 8 - Math.min(hours, 24) * 1.4 + Math.min(0, 24 - hours) * 0.1
  if ((q.mag < BIG_QUAKE && shaking(q) < STRONG_SHAKING) || hours >= 24) return usual
  const fresh = 122 + q.mag - Math.min(hours, FRESH_HOURS) * 2
  const faded = Math.max(0, hours - FRESH_HOURS) / (24 - FRESH_HOURS)
  return Math.max(usual, fresh + (usual - fresh) * faded)
}

function quakeStories(quakes: Quake[], now: number, officialDown: boolean): Story[] {
  const official = quakes.filter((q) => q.source === 'BMKG')
  return quakes
    .filter((q) => (q.source === 'BMKG' || isUnreported(q, official, officialDown)) && now - q.time < quakeLife(q, isTsunamiRisk(q, officialDown)))
    .map((q): Story => {
      const hours = (now - q.time) / HOUR
      const risk = isTsunamiRisk(q, officialDown) && hours < 24
      const weight = risk ? 200 - hours : quakeWeight(q, hours)
      const place = plainPlace(q.place)
      return {
        key: `${risk ? 'tsunami' : 'quake'}-${q.id}`,
        layer: 'quakes',
        id: q.id,
        weight,
        title: risk ? `Tsunami possible after M ${q.mag.toFixed(1)}` : weight >= URGENT ? `M ${q.mag.toFixed(1)} earthquake, ${place.replace(/^(On land|At sea), /, '')}` : place,
        sub: [formatAgo(q.time, now), risk ? place : q.felt ? 'people felt it' : `${Math.round(q.depthKm)} km deep`].join(', '),
        spoken: risk ? `Tsunami possible after magnitude ${q.mag.toFixed(1)} earthquake, ${place}` : `Magnitude ${q.mag.toFixed(1)} earthquake, ${place}`,
        figure: q.mag.toFixed(1),
        tone: risk ? 'var(--danger)' : 'var(--c-quakes)',
      }
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
}

function volcanoStories(volcanoes: Volcano[]): Story[] {
  return volcanoes
    .filter((v) => v.level >= 3 || v.erupting)
    .map((v): Story => ({
      key: `volcano-${v.code}`,
      layer: 'volcanoes',
      id: v.code,
      weight: v.level === 4 ? 130 : (v.level === 3 ? 70 : 58) + (v.erupting ? 6 : 0),
      title: v.erupting ? `${v.name} is erupting` : `${v.name} is restless`,
      sub: `${levelNames[v.level]}, level ${v.level} of 4, ${v.province}`,
      tone: `var(--lvl-${v.level})`,
    }))
    .sort((a, b) => b.weight - a.weight)
}

function airStory(stations: AirStation[]): Story[] {
  const bad = stations.filter((s) => s.ispu > 100 && !isDoubtful(s, stations)).sort((a, b) => b.ispu - a.ispu)
  const worst = bad[0]
  if (!worst) return []
  return [
    {
      key: `air-${worst.id}`,
      layer: 'air',
      id: worst.id,
      weight: Math.min(110, 38 + worst.ispu / 6),
      title: `Air is ${airWords[worst.category] ?? 'bad'} in ${niceName(worst.city)}`,
      sub: bad.length > 1 ? `${bad.length - 1} more over the limit in Indonesia` : `${worst.province ? niceName(worst.province) : 'Indonesia'}, the only station over the limit`,
      figure: worst.ispu > ISPU_TOP ? '500+' : String(worst.ispu),
      tone: worst.ispu > 200 ? 'var(--lvl-4)' : 'var(--lvl-3-text)',
    },
  ]
}

function fireStory(provinces: ProvinceFires[]): Story[] {
  const top = provinces[0]
  if (!top || top.high < FIRE_FLOOR) return []
  const others = provinces.slice(1).filter((p) => p.high >= FIRE_FLOOR).length
  return [
    {
      key: `fire-${top.province}`,
      layer: 'karhutla',
      id: hotspotKey(top.strongest),
      weight: Math.min(105, 40 + top.high / 6),
      title: `Fires in ${niceName(top.province)}`,
      sub: `${formatNumber(top.high)} sure hotspots in 24 hours${others ? `, ${plural(others, 'more province', 'more provinces')} burning` : ''}`,
      tone: 'var(--lvl-4)',
    },
  ]
}

function reportStories(reports: Report[], now: number): Story[] {
  const places = new Map<string, Report[]>()
  for (const r of reports) {
    if (r.type !== 'flood' || now - r.time > REPORT_WINDOW) continue
    const place = reportPlace(r)
    places.set(place, [...(places.get(place) ?? []), r])
  }
  return [...places.entries()]
    .map(([place, list]): Story => {
      const newest = [...list].sort((a, b) => b.time - a.time)[0]
      return {
        key: `flood-${place}`,
        layer: 'reports',
        id: newest.id,
        weight: Math.min(95, 44 + list.length * 6),
        title: `Flood ${place}`,
        sub: `${plural(list.length, 'report')} from people there, ${formatAgo(newest.time, now)}`,
        tone: 'var(--c-reports)',
      }
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
}

function emergencyStories(flights: Flight[]): Story[] {
  return flights.map((f) => ({
    key: `emergency-${f.hex}-${distressOf(f)}`,
    layer: 'flights' as const,
    id: f.hex,
    weight: 120,
    title: `Emergency signal from ${f.callsign ?? f.reg ?? 'an aircraft'}`,
    sub: distressOf(f) ?? 'Squawk 7700',
    tone: 'var(--lvl-4)',
  }))
}

function spread(stories: Story[]): Story[] {
  const seen = new Map<LayerId, number>()
  return stories
    .sort((a, b) => b.weight - a.weight)
    .map((story) => {
      const before = seen.get(story.layer) ?? 0
      seen.set(story.layer, before + 1)
      return { story, order: story.weight >= URGENT ? story.weight : story.weight - before * REPEAT_COST }
    })
    .sort((a, b) => b.order - a.order)
    .map(({ story }) => story)
}

export function headlineOf({ layer, figure, title, sub, weight }: Story): Pick<Story, 'title' | 'sub'> {
  if (!figure || weight >= URGENT) return { title, sub }
  return layer === 'air' ? { title, sub: `ISPU ${figure}, ${sub}` } : { title: `M ${figure}, ${title}`, sub }
}

export function storiesFor(stories: Story[], layers: LayerId[]): Story[] {
  const matters = (s: Story) => s.weight >= URGENT || layers.includes(s.layer)
  return stories.filter(matters)
}

export function pickStories(input: NewsInput): Story[] {
  const { now } = input
  return spread([
    ...quakeStories(input.quakes ?? [], now, input.officialDown ?? false),
    ...volcanoStories(input.volcanoes ?? []),
    ...airStory(input.air ?? []),
    ...fireStory(input.fires ?? []),
    ...reportStories(input.reports ?? [], now),
    ...emergencyStories(input.emergencies ?? []),
  ])
}

export function latestQuake(quakes: Quake[] | undefined): Quake | undefined {
  return quakes?.filter((q) => q.source === 'BMKG').sort((a, b) => b.time - a.time)[0]
}
