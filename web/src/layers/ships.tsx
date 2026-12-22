import { useCallback, useEffect, useMemo } from 'react'
import type { Feature } from 'geojson'
import { formatAgo, formatCoord, formatNumber } from '../lib/format'
import type { LonLat } from '../lib/geo'
import { useNow } from '../lib/useNow'
import { useMap } from '../map/context'
import { settle } from '../map/focus'
import { labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { useMotionLoop } from '../map/useMotionLoop'
import { usePalette } from '../map/usePalette'
import { serverClock } from '../motion/clock'
import { Tracker, frameInterval, type Fix } from '../motion/tracker'
import { useLayerOn, useSelectedId, useStore } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, More, Section, StaleNote, Stats } from '../ui/Detail'
import { TrailBook, trailLine } from './trails'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface Ship {
  mmsi: number
  name?: string
  lat: number
  lon: number
  speed?: number | null
  course?: number | null
  heading?: number | null
  status?: number
  shipType?: number
  destination?: string
  callsign?: string
  time: number
  fixAt?: number
}

const KNOT_MS = 0.514444
const MOVING_KN = 0.5
const TRAIL_MS = 60 * 60_000

const statusNames = ['Under way', 'At anchor', 'Not under command', 'Hard to manoeuvre', 'Limited by its draught', 'Moored', 'Aground', 'Fishing', 'Under sail']

function typeName(code?: number): string | undefined {
  if (code === undefined || code === 0) return undefined
  if (code === 30) return 'Fishing boat'
  if (code === 31 || code === 32 || code === 52) return 'Tug'
  if (code === 35) return 'Military ship'
  if (code === 36) return 'Sailing boat'
  if (code === 37) return 'Pleasure boat'
  if (code >= 40 && code < 50) return 'Fast ferry'
  if (code === 50) return 'Pilot boat'
  if (code === 51) return 'Rescue ship'
  if (code >= 60 && code < 70) return 'Passenger ship'
  if (code >= 70 && code < 80) return 'Cargo ship'
  if (code >= 80 && code < 90) return 'Tanker'
  return undefined
}

function speedOf(s: Ship): number | undefined {
  return s.speed ?? undefined
}

function courseOf(s: Ship): number | undefined {
  return s.course ?? s.heading ?? undefined
}

function isMoving(s: Ship): boolean {
  return (speedOf(s) ?? 0) > MOVING_KN && s.status !== 1 && s.status !== 5
}

function shipName(s: Ship): string {
  return s.name?.trim() || `Ship ${s.mmsi}`
}

function stateOf(s: Ship): string {
  if (speedOf(s) === undefined && s.status === undefined) return 'Speed not sent'
  if (!isMoving(s) && (speedOf(s) ?? 0) <= MOVING_KN) return s.status === 1 || s.status === 5 ? statusNames[s.status] : 'Not moving'
  return s.status !== undefined ? (statusNames[s.status] ?? 'Under way') : 'Under way'
}

const trails = new TrailBook()
const tracker = new Tracker({ coastMs: 8 * 60_000, easeMs: 2 * 60_000, snapM: 3000 })

export function useShips(enabled = true) {
  return useEnvelope<Ship[]>({ key: 'ships', path: '/api/ships', enabled, staleMs: 2 * 60_000, pollMs: 2 * 60_000, persist: false })
}

function ShipsLayer() {
  const on = useLayerOn('ships')
  const query = useShips(on)
  const palette = usePalette()
  const map = useMap()
  const env = query.data
  const selected = useSelectedId('ships')

  useEffect(() => {
    if (!env) return
    const now = Date.now()
    serverClock.observe(env.serverNow, now)
    tracker.update(
      env.items.map((s): Fix => ({ id: String(s.mmsi), lon: s.lon, lat: s.lat, at: s.fixAt ?? s.time, speed: (speedOf(s) ?? 0) * KNOT_MS, course: courseOf(s), moving: isMoving(s) && courseOf(s) !== undefined })),
      serverClock.now(now),
    )
    trails.record(env.items.map((s) => ({ id: String(s.mmsi), lon: s.lon, lat: s.lat, t: s.time })), now)
  }, [env])

  const specs = useMemo<LayerSpec[]>(
    () => [
      { id: 'ships-trail', type: 'line', filter: ['==', ['get', 'role'], 'trail'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': palette.v('--c-ships'), 'line-width': 3, 'line-opacity': 0.7 } } as LayerSpec,
      { id: 'ships-ring', type: 'symbol', filter: ['==', ['get', 'role'], 'ring'], layout: { 'icon-image': 'ring', 'icon-allow-overlap': true, 'icon-ignore-placement': true } } as LayerSpec,
      {
        id: 'ships-icon',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'ship'],
        layout: {
          'icon-image': ['case', ['==', ['get', 'known'], 1], 'ship-ship', 'dot-ship'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.42, 8, 0.7, 12, 1],
          'icon-rotate': ['get', 'course'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'text-field': ['step', ['zoom'], '', 9, ['get', 'label']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { ...labelPaint(palette), 'icon-opacity': ['case', ['==', ['get', 'moving'], 1], 1, 0.7] },
      } as LayerSpec,
    ],
    [palette],
  )
  const push = useMapLayer({ owner: 'ships', sourceId: 'ships', layers: specs, visible: on, interactive: ['ships-icon'], moving: true })

  const draw = useCallback(
    (now: number) => {
      if (!map || !env) return Infinity
      const time = serverClock.now(now)
      const zoom = map.getZoom()
      const features: Feature[] = []
      let wait = 5000
      for (const s of env.items) {
        const id = String(s.mmsi)
        const pose = tracker.pose(id, time)
        if (!pose) continue
        const at: LonLat = [pose.lon, pose.lat]
        const moving = isMoving(s)
        if (moving) wait = Math.min(wait, frameInterval((speedOf(s) ?? 0) * KNOT_MS, pose.lat, zoom))
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: at },
          properties: { id, role: 'ship', course: pose.course, known: courseOf(s) === undefined ? 0 : 1, moving: moving ? 1 : 0, label: shipName(s), title: [shipName(s), typeName(s.shipType), stateOf(s).toLowerCase()].filter(Boolean).join(', ') },
        })
        if (id !== selected) continue
        features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { role: 'ring' } })
        const line = trailLine(trails.get(id), at, time - TRAIL_MS)
        if (line.length > 1) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: { role: 'trail' } })
      }
      push({ type: 'FeatureCollection', features })
      return Math.max(50, wait)
    },
    [map, env, selected, push],
  )
  useMotionLoop(on && !!env, draw, `${env?.fetchedAt}|${selected}`)

  const selection = useStore((s) => s.selection)
  useEffect(() => {
    if (!map || !selected || selection?.kind !== 'item') return
    const pose = tracker.pose(selected, serverClock.now())
    if (pose) settle(selection, [pose.lon, pose.lat])
  }, [map, selection, selected, env])

  useLayerStatus('ships', on, query, { count: env?.items.length, note: 'heard in the last 45 min', staleAfterMs: 10 * 60_000 })
  return null
}

function ShipDetail({ id }: { id: string }) {
  const { data } = useShips()
  const now = useNow(5000)
  const s = data?.items.find((i) => String(i.mmsi) === id)
  if (!s) return <Gone layer="ships" loading={data ? false : undefined} what="This ship moved out of receiver range." />
  const knots = speedOf(s)
  const course = courseOf(s)
  const pose = tracker.pose(id, serverClock.now(now))

  return (
    <>
      <DetailHeader layer="ships" title={shipName(s)} subtitle={[typeName(s.shipType), stateOf(s)].filter(Boolean).join(', ')} />
      <StaleNote layer="ships" />
      <Stats
        items={[
          { label: 'Speed', value: knots === undefined ? 'Unknown' : formatNumber(Math.round(knots * 1.852)), unit: knots === undefined ? undefined : 'km/h', sub: knots === undefined ? undefined : `${knots.toFixed(1)} knots` },
          { label: 'Course', value: course === undefined ? 'Unknown' : `${Math.round(course)}°` },
          { label: 'Last heard', value: formatAgo(s.time, serverClock.now(now)) },
        ]}
      />
      <Facts
        rows={[
          ['Going to', s.destination],
          ['Position', <span className="num">{pose ? formatCoord(pose.lat, pose.lon) : formatCoord(s.lat, s.lon)}</span>],
        ]}
      />
      <More label="Technical details">
        <Facts
          rows={[
            ['MMSI', String(s.mmsi)],
            ['Callsign', s.callsign],
          ]}
        />
      </More>
      <Section>
        <ExternalLink href={`https://www.marinetraffic.com/en/ais/details/ships/mmsi:${s.mmsi}`}>Ship on MarineTraffic</ExternalLink>
      </Section>
    </>
  )
}

export const shipsModule = { Layer: ShipsLayer, Detail: ShipDetail }
