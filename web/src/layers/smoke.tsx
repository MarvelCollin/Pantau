import { useEffect, useMemo, useRef } from 'react'
import { useNow } from '../lib/useNow'
import type { Feature, FeatureCollection } from 'geojson'
import type { CanvasSource } from 'maplibre-gl'
import { Pause, Play } from '@phosphor-icons/react'
import { formatCoord, formatNumber } from '../lib/format'
import { bearing, compass, distanceKm, type LonLat } from '../lib/geo'
import { homeZone } from '../lib/time'
import { firstLabelLayer, useMap } from '../map/context'
import { nearestTown } from '../map/towns'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn, useStore } from '../state/store'
import { positionOf, useTimeline } from '../time/timeline'
import { ActionButton, Actions, DetailHeader, Facts, Gone, Lead, Prose, Section, StaleNote } from '../ui/Detail'
import { gridOf, hazeStops, paintHaze, sizeOf, type SmokeCell } from './haze'
import { smokeAirMissing } from './missing'
import { hoursAhead, whenAt } from './smokeTimes'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface SmokePlume {
  id: string
  lat: number
  lon: number
  hotspots: number
  high: number
  regency: string
  province: string
  transportKmh: number
  path: LonLat[]
}

export interface Smoke {
  start: number
  pmStepHours: number
  cells: SmokeCell[]
  plumes: SmokePlume[]
}

const HOURS = 24
const CURRENT_MS = 3 * 3600_000
const HAZE = 'smoke-haze'

export function positionAt(plume: SmokePlume, hour: number): LonLat {
  const last = plume.path.length - 1
  const h = Math.max(0, Math.min(hour, last))
  const i = Math.floor(h)
  const a = plume.path[i]
  const b = plume.path[Math.min(i + 1, last)]
  return [a[0] + (b[0] - a[0]) * (h - i), a[1] + (b[1] - a[1]) * (h - i)]
}

export function describeSpot(plume: SmokePlume, hour: number) {
  const at = positionAt(plume, hour)
  const town = nearestTown(at)
  const moved = distanceKm(plume.path[0], at)
  if (moved < 5) return 'Still over the fires'
  if (town.km <= 40) return `Over ${town.name}`
  return `${formatNumber(Math.round(moved))} km ${compass(bearing(plume.path[0], at))}, ${Math.round(town.km)} km from ${town.name}`
}

export function pmWord(pm: number) {
  if (pm <= 15) return 'Good'
  if (pm <= 55) return 'Moderate'
  if (pm <= 150) return 'Unhealthy'
  if (pm <= 250) return 'Very unhealthy'
  return 'Hazardous'
}

export function useSmoke(enabled = true) {
  return useEnvelope<Smoke>({ key: 'smoke', path: '/api/karhutla/smoke', enabled, staleMs: 30 * 60_000, pollMs: 60 * 60_000 })
}

function useHaze(on: boolean, payload: Smoke | undefined, hour: number) {
  const map = useMap()
  const theme = useStore((s) => s.theme)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const grid = useMemo(() => (payload ? gridOf(payload.cells) : null), [payload])

  useEffect(() => {
    if (!map || !on || !grid) return
    const el = document.createElement('canvas')
    Object.assign(el, sizeOf(grid))
    canvas.current = el
    map.addSource(HAZE, {
      type: 'canvas',
      canvas: el,
      animate: false,
      coordinates: [
        [grid.west, grid.north],
        [grid.east, grid.north],
        [grid.east, grid.south],
        [grid.west, grid.south],
      ],
    })
    map.addLayer({ id: HAZE, type: 'raster', source: HAZE, metadata: { pantau: 'smoke' }, paint: { 'raster-fade-duration': 0, 'raster-opacity': 0.9 } }, firstLabelLayer(map))
    return () => {
      canvas.current = null
      if (!map.style) return
      if (map.getLayer(HAZE)) map.removeLayer(HAZE)
      if (map.getSource(HAZE)) map.removeSource(HAZE)
    }
  }, [map, on, grid])

  useEffect(() => {
    if (!map || !on || !grid || !payload || !canvas.current) return
    paintHaze(canvas.current, grid, hour, payload.pmStepHours, hazeStops[theme])
    const source = map.getSource(HAZE) as CanvasSource | undefined
    source?.play()
    source?.pause()
    map.triggerRepaint()
  }, [map, on, grid, payload, hour, theme])
}

function SmokeLayer() {
  const on = useLayerOn('smoke')
  const query = useSmoke(on)
  const palette = usePalette()
  const payload = query.data?.items
  const tick = useNow(5 * 60_000)
  const track = useTimeline((s) => s.tracks.smoke)
  const position = useTimeline((s) => s.positions.smoke)
  const hour = track ? Math.round(positionOf(track, position) * 20) / 20 : 0

  useEffect(() => {
    if (!on || !payload) return
    const start = payload.start * 1000
    const { setTrack } = useTimeline.getState()
    setTrack('smoke', {
      label: 'Smoke',
      times: Array.from({ length: HOURS + 1 }, (_, h) => start + h * 3600_000),
      rest: Math.max(0, Math.min(HOURS, (Date.now() - start) / 3600_000)),
      smooth: true,
      stepsPerSecond: 2,
      credit: 'Forecast, Open-Meteo and CAMS',
    })
  }, [on, payload, tick])

  useEffect(() => {
    if (!on) return
    return () => useTimeline.getState().setTrack('smoke', null)
  }, [on])

  useHaze(on, payload, hour)

  const data = useMemo<FeatureCollection | undefined>(() => {
    if (!payload) return undefined
    const sources: Feature[] = []
    const moving: Feature[] = []
    for (const p of payload.plumes) {
      const properties = { id: p.id, hotspots: p.hotspots, title: `Smoke from ${p.regency || 'fires'}, ${formatNumber(p.hotspots)} hotspots` }
      sources.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { ...properties, role: 'source' } })
      if (p.path.length < 2) continue
      moving.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: p.path }, properties: { ...properties, role: 'ahead' } })
      if (hour < 0.05) continue
      const head = positionAt(p, hour)
      const travelled = [...p.path.slice(0, Math.min(Math.floor(hour), p.path.length - 1) + 1), head]
      moving.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: travelled }, properties: { ...properties, role: 'path' } })
      moving.push({ type: 'Feature', geometry: { type: 'Point', coordinates: head }, properties: { ...properties, role: 'head', course: bearing(positionAt(p, Math.max(0, hour - 1)), head) } })
    }
    return { type: 'FeatureCollection', features: [...sources, ...moving] }
  }, [payload, hour])

  const specs = useMemo<LayerSpec[]>(() => {
    const color = palette.v('--c-smoke')
    const width = ['interpolate', ['linear'], ['get', 'hotspots'], 4, 2, 300, 3.5, 1000, 5]
    return [
      { id: 'smoke-ahead', type: 'line', filter: ['==', ['get', 'role'], 'ahead'], layout: { 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.75, 'line-dasharray': [0.1, 2.2] } },
      { id: 'smoke-path', type: 'line', filter: ['==', ['get', 'role'], 'path'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width } },
      {
        id: 'smoke-source',
        type: 'circle',
        filter: ['==', ['get', 'role'], 'source'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.5, 6, ['interpolate', ['linear'], ['get', 'hotspots'], 4, 5, 300, 8, 1000, 11]],
          'circle-color': palette.v('--lvl-4'),
          'circle-stroke-color': palette.line,
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 6, 2],
        },
      },
      {
        id: 'smoke-head',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'head'],
        layout: {
          'icon-image': 'arrow-smoke',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.36, 6, ['interpolate', ['linear'], ['get', 'hotspots'], 4, 0.6, 1000, 0.95]],
          'icon-rotate': ['get', 'course'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
    ] as LayerSpec[]
  }, [palette])

  useMapLayer({ owner: 'smoke', sourceId: 'smoke', layers: specs, data, visible: on, interactive: ['smoke-source', 'smoke-head', 'smoke-path', 'smoke-ahead'] })

  useLayerStatus('smoke', on, query, {
    count: payload?.plumes.length,
    note: payload?.plumes.length === 1 ? 'large fire area' : 'large fire areas',
    staleAfterMs: 4 * 3600_000,
  })
  return null
}

function SmokeDetail({ id }: { id: string }) {
  const { data } = useSmoke()
  const playing = useTimeline((s) => s.playing && s.active === 'smoke')
  const payload = data?.items
  const p = payload?.plumes.find((i) => i.id === id)
  if (!payload || !p) return <Gone layer="smoke" loading={payload ? false : undefined} />
  const start = payload.start * 1000
  const end = p.path[p.path.length - 1]
  const travelled = distanceKm(p.path[0], end)
  const cell = payload.cells.map((c) => ({ c, km: distanceKm([c[1], c[0]], [p.lon, p.lat]) })).sort((a, b) => a.km - b.km)[0]?.c
  const pm = cell?.[4] ?? -1
  const now = Date.now()
  const steps = hoursAhead(start, p.path.length, now)
  const old = now - start > CURRENT_MS
  const from = whenAt(start, now, homeZone)

  return (
    <>
      <DetailHeader layer="smoke" title={`Smoke from ${p.regency || 'a fire area'}`} subtitle={`${formatNumber(p.hotspots)} hotspots, ${p.province || 'Indonesia'}`} />
      <StaleNote layer="smoke" />
      <Lead
        value={formatNumber(Math.round(travelled))}
        unit={`km ${compass(bearing(p.path[0], end))}`}
        label={`in ${old ? `the ${p.path.length - 1} hours after ${from}` : `the next ${p.path.length - 1} hours`}, in a straight line`}
      />
      <Actions>
        <ActionButton
          primary
          onClick={() => {
            const { seek, play, pause } = useTimeline.getState()
            if (playing) return pause()
            seek('smoke', 0)
            play('smoke')
            useStore.getState().setDetent('peek')
          }}
        >
          {playing ? <Pause size={18} weight="fill" aria-hidden="true" /> : <Play size={18} weight="fill" aria-hidden="true" />}
          {playing ? 'Pause' : 'Play the next day'}
        </ActionButton>
      </Actions>
      {steps.length > 0 && (
        <Section title="Where it goes">
          <Facts rows={steps.map((h): [string, string] => [whenAt(start + h * 3600_000, now, homeZone), describeSpot(p, h)])} />
        </Section>
      )}
      <Section title={old ? `At the fires, ${from}` : 'At the fires now'}>
        <Facts
          rows={[
            ['Wind near the ground', cell ? `${Math.round(cell[2] * 3.6)} km/h from the ${compass(cell[3])}` : undefined],
            ['Smoke in the air', pm >= 0 ? `${pmWord(pm)}, PM2.5 ${Math.round(pm)} µg/m³` : undefined],
            ['High confidence', `${formatNumber(p.high)} of ${formatNumber(p.hotspots)} hotspots`],
            ['Location', <span className="num">{formatCoord(p.lat, p.lon)}</span>],
          ]}
        />
      </Section>
      <Section>
        <Prose>The line follows forecast wind about 750 m up, where peat smoke usually travels. {smokeAirMissing(data?.missing) ? 'Real smoke spreads wider than a line, but smoke in the air is not available now.' : 'Real smoke spreads wider than a line. The brown haze on the map shows it, calculated around the fires only.'}</Prose>
      </Section>
    </>
  )
}

export const smokeModule = { Layer: SmokeLayer, Detail: SmokeDetail }
