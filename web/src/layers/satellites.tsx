import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { serverClock } from '../motion/clock'
import { nearestTown } from '../map/towns'
import type { Feature } from 'geojson'
import type { OMMJsonObject } from 'satellite.js'
import { getJson } from '../lib/api'
import { formatCoord, formatNumber } from '../lib/format'
import { unwrap, type LonLat } from '../lib/geo'
import { oceanAt } from '../lib/ocean'
import { useNow } from '../lib/useNow'
import { useMap } from '../map/context'
import { settle } from '../map/focus'
import { labelOffset, labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { useMotionLoop } from '../map/useMotionLoop'
import { usePalette } from '../map/usePalette'
import { frameInterval } from '../motion/tracker'
import { useLayerOn, useSelectedId, useStore } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Prose, Section, Stats } from '../ui/Detail'
import type { PathPoint, SatPosition, WorkerIn, WorkerOut } from '../workers/satellites.worker'
import { satelliteName, tidySatellites } from './satelliteList'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

const GROUND_SPEED = 7300
const TRACK_EVERY_MS = 5 * 60_000

async function straightFromSource(signal: AbortSignal) {
  const lists = await Promise.all(['stations', 'visual'].map((group) => getJson<OMMJsonObject[]>(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`, signal)))
  return { fetchedAt: Date.now(), items: lists.flat() }
}

export function useElements(enabled: boolean) {
  const query = useEnvelope<OMMJsonObject[]>({ key: 'satellites', path: '/api/satellites', fallback: straightFromSource, enabled, staleMs: 6 * 3600_000, pollMs: 6 * 3600_000 })
  const raw = query.data
  const data = useMemo(() => raw && { ...raw, items: tidySatellites(raw.items) }, [raw])
  return { ...query, data }
}

const live: { positions: SatPosition[]; path: { id: string; points: PathPoint[] } | null } = { positions: [], path: null }

function SatellitesLayer() {
  const on = useLayerOn('satellites')
  const query = useElements(on)
  const palette = usePalette()
  const map = useMap()
  const worker = useRef<Worker | null>(null)
  const selected = useSelectedId('satellites')
  const items = query.data?.items
  const names = useMemo(() => new Map((items ?? []).map((o) => [String(o.NORAD_CAT_ID), satelliteName(o)])), [items])
  const [overhead, setOverhead] = useState<number>()

  const specs = useMemo<LayerSpec[]>(() => {
    const color = palette.v('--c-satellites')
    return [
      { id: 'satellites-next', type: 'line', filter: ['==', ['get', 'role'], 'next'], layout: { 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': 2, 'line-dasharray': [0.1, 2.4], 'line-opacity': 0.8 } },
      { id: 'satellites-past', type: 'line', filter: ['==', ['get', 'role'], 'past'], layout: { 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': 2.5, 'line-opacity': 0.55 } },
      { id: 'satellites-ring', type: 'symbol', filter: ['==', ['get', 'role'], 'ring'], layout: { 'icon-image': 'ring', 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      {
        id: 'satellites-icon',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'sat'],
        layout: {
          'icon-image': 'satellite-satellite',
          'icon-size': ['case', ['==', ['get', 'main'], 1], 0.95, 0.55],
          'icon-rotate': 45,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'main'],
          'text-field': ['step', ['zoom'], ['case', ['==', ['get', 'main'], 1], ['get', 'label'], ''], 5, ['get', 'label']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': labelOffset(selected, 1.3),
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: labelPaint(palette),
      },
    ] as LayerSpec[]
  }, [palette, selected])
  const push = useMapLayer({ owner: 'satellites', sourceId: 'satellites', layers: specs, visible: on, interactive: ['satellites-icon'], moving: true })

  const paint = useRef(() => {})
  paint.current = () => {
    const features: Feature[] = []
    for (const p of live.positions) {
      const name = names.get(p.id)
      if (!name) continue
      const at: LonLat = [p.lon, p.lat]
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: at },
        properties: { id: p.id, role: 'sat', main: /station|telescope/i.test(name) ? 1 : 0, label: name, title: `${name}, ${formatNumber(Math.round(p.altKm))} km up` },
      })
      if (p.id !== selected) continue
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { role: 'ring' } })
      if (live.path?.id !== selected) continue
      const now = serverClock.now()
      const past = live.path.points.filter((q) => q.t < now).map((q): LonLat => [q.lon, q.lat])
      const next = live.path.points.filter((q) => q.t > now).map((q): LonLat => [q.lon, q.lat])
      const before = unwrap([at, ...past.reverse()])
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: before }, properties: { role: 'past' } })
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: unwrap([at, ...next]) }, properties: { role: 'next' } })
    }
    push({ type: 'FeatureCollection', features })
  }

  useEffect(() => {
    if (!on || !items) return
    const w = new Worker(new URL('../workers/satellites.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      if (e.data.type === 'positions') live.positions = e.data.items
      else live.path = { id: e.data.id, points: e.data.points }
      paint.current()
    }
    w.postMessage({ type: 'load', omm: items } satisfies WorkerIn)
    return () => {
      w.terminate()
      worker.current = null
      live.positions = []
      live.path = null
    }
  }, [on, items])

  const draw = useCallback(
    (now: number) => {
      if (!map || !worker.current) return 200
      worker.current.postMessage({ type: 'tick', time: serverClock.now(now) } satisfies WorkerIn)
      return Math.max(60, frameInterval(GROUND_SPEED, map.getCenter().lat, map.getZoom(), 0.5))
    },
    [map],
  )
  useMotionLoop(on && !!items, draw, items)

  useEffect(() => {
    if (!on || !selected || !items) return
    const ask = () => worker.current?.postMessage({ type: 'track', id: selected, time: serverClock.now() } satisfies WorkerIn)
    ask()
    const timer = setInterval(ask, TRACK_EVERY_MS)
    return () => clearInterval(timer)
  }, [on, selected, items])

  const selection = useStore((s) => s.selection)
  useEffect(() => {
    if (!map || !selected || selection?.kind !== 'item') return
    const timer = setInterval(() => {
      const p = live.positions.find((s) => s.id === selected)
      if (p) settle(selection, [p.lon, p.lat])
    }, 200)
    return () => clearInterval(timer)
  }, [map, selection, selected])

  useEffect(() => {
    if (!on) return
    const count = () => {
      const bounds = useStore.getState().view?.bounds
      if (!bounds || live.positions.length === 0) return
      const [w, s, e, n] = bounds
      setOverhead(live.positions.filter((p) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e).length)
    }
    const timer = setInterval(count, 2000)
    return () => clearInterval(timer)
  }, [on])

  useLayerStatus('satellites', on, query, { count: items ? overhead : undefined, note: `over this view, of ${items?.length ?? 0}`, staleAfterMs: 48 * 3600_000 })
  return null
}

const EARTH_KM = 6371
const MU = 398600.4418

function orbitOf(o: OMMJsonObject) {
  const n = (Number(o.MEAN_MOTION) * 2 * Math.PI) / 86400
  const a = Math.cbrt(MU / (n * n))
  const e = Number(o.ECCENTRICITY)
  return {
    periodMin: 1440 / Number(o.MEAN_MOTION),
    low: a * (1 - e) - EARTH_KM,
    high: a * (1 + e) - EARTH_KM,
    tilt: Number(o.INCLINATION),
    launched: o.OBJECT_ID?.slice(0, 4),
  }
}

function overWhat(lon: number, lat: number): string {
  const town = nearestTown([lon, lat])
  return town.km < 1500 ? `${formatNumber(Math.round(town.km))} km from ${town.name}, ` : `${oceanAt(lon, lat)}, `
}

function SatelliteDetail({ id }: { id: string }) {
  useNow(1000)
  const { data } = useElements(true)
  const elements = data?.items.find((o) => String(o.NORAD_CAT_ID) === id)
  if (!elements) return <Gone layer="satellites" loading={data ? false : undefined} />
  const p = live.positions.find((s) => s.id === id)
  const orbit = orbitOf(elements)

  return (
    <>
      <DetailHeader layer="satellites" title={satelliteName(elements)} subtitle={orbit.launched ? `Launched in ${orbit.launched}` : undefined} />
      <Stats
        items={[
          { label: 'Height', value: p ? formatNumber(Math.round(p.altKm)) : '...', unit: 'km' },
          { label: 'Speed', value: p ? formatNumber(Math.round((p.speedKms * 3600) / 100) * 100) : '...', unit: 'km/h' },
          { label: 'One lap', value: Math.round(orbit.periodMin), unit: 'min' },
        ]}
      />
      <Prose>The solid line is where it was in the last 45 minutes. The dotted line is where it goes in the next hour and a half.</Prose>
      <Facts
        rows={[
          ['Now above', p ? <span className="num">{overWhat(p.lon, p.lat)}{formatCoord(p.lat, p.lon)}</span> : undefined],
          ['Orbit', <span className="num">about {formatNumber(Math.round((orbit.low + orbit.high) / 20) * 10)} km above the equator, tilted {orbit.tilt.toFixed(1)}°</span>],
          ['Catalog number', id],
        ]}
      />
      <Section>
        <ExternalLink href={`https://www.n2yo.com/satellite/?s=${id}`}>When it passes over you, on N2YO</ExternalLink>
        <ExternalLink href={`https://celestrak.org/satcat/table-satcat.php?CATNR=${id}`}>Catalog entry on CelesTrak</ExternalLink>
      </Section>
    </>
  )
}

export const satellitesModule = { Layer: SatellitesLayer, Detail: SatelliteDetail }
