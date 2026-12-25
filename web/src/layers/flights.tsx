import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import type { Feature } from 'geojson'
import type { Map as MapLibre, RasterDEMTileSource } from 'maplibre-gl'
import { AirplaneTilt, Cube } from '@phosphor-icons/react'
import { getEnvelope, getJson } from '../lib/api'
import { formatAgo, formatCoord, formatNumber } from '../lib/format'
import { greatCircle, type LonLat } from '../lib/geo'
import { countryName } from '../lib/place'
import { clockThere } from '../lib/worldTime'
import { clockAt, homeZone } from '../lib/time'
import { useNow } from '../lib/useNow'
import { camera } from '../map/camera'
import { useMap } from '../map/context'
import { settle } from '../map/focus'
import { labelOffset, labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { MODELS_FROM_ZOOM, PlaneModels, type PlaneModel } from '../map/planeModels'
import { useMotionLoop } from '../map/useMotionLoop'
import { useRaised } from '../map/useRaised'
import { usePalette } from '../map/usePalette'
import { serverClock } from '../motion/clock'
import { Pace } from '../motion/pace'
import { Tracker, frameInterval, metresPerPixel, type Fix, type Pose } from '../motion/tracker'
import { useLayerOn, useSelectedId, useStore } from '../state/store'
import { Actions, ActionButton, DetailHeader, ExternalLink, Facts, Gone, More, NewTabNote, Notice, Photo, Section, Stats } from '../ui/Detail'
import { aircraft, cityName, movesAlong, planeShape, planeTone, routeLabel, servesAirport, stillText, type Aircraft, type Flight, type RouteAirport } from './aircraft'
import { airlineName, flightNumber } from './airlines'
import { typeLabel } from './aircraftTypes'
import { arrivalZone, durationText, minutesLeft, phaseOf, progressOf, smoothArrival, type FlightState, type Leg, type Phase } from './arrival'
import { cellsFor } from './cells'
import { lowGroundMetres } from './lowGround'
import { drawnHeight, type Raised } from './planeHeight'
import { TrailBook, trailLine } from './trails'
import { distressOf } from './facts'
import { useLayerStatus } from './useLayerStatus'
import styles from './flights.module.css'

interface Airport {
  iata_code?: string
  icao_code: string
  name: string
  municipality?: string
  country_name?: string
  latitude: number
  longitude: number
}

interface KnownRoute {
  airline?: { name: string }
  origin: Airport
  destination: Airport
}

interface PhotoInfo {
  src: string
  width: number
  height: number
  link: string
  photographer: string
}

const KNOT_MS = 0.514444
const FOOT_M = 0.3048
const DETAIL_IN = 6.2
const DETAIL_OUT = 5.8
const FADE_IN_MS = 300
const TRAIL_MS = 15 * 60_000
const EXAGGERATION = 1.35
const HIGHEST_NEAR_GROUND_M = 7000
const FASTEST_FRAME_MS = 24
const LAG_PIXELS = 6
const LEAVE_MS = 350
const GROUND_CHECK_MS = 250
const UNSEEN_PIXELS = 4
const CALM_OPACITY = 0.75
const MODEL_PIXELS = 46
const CHOSEN_MODEL_PIXELS = 104

function buildOf(f: Flight): PlaneModel['build'] | undefined {
  const shape = planeShape(f)
  return shape === 'dot' ? undefined : shape
}

function channels(color: string): [number, number, number] {
  const probe = document.createElement('canvas').getContext('2d')!
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [red, green, blue] = probe.getImageData(0, 0, 1, 1).data
  return [red / 255, green / 255, blue / 255]
}

const trails = new TrailBook()
const tracker = new Tracker({ coastMs: 90_000, easeMs: 30_000, snapM: 2500, arcMs: 20_000 })
const arrivals = new Map<string, number>()

export function useAircraftVersion(): number {
  return useSyncExternalStore(aircraft.subscribe, aircraft.snapshot)
}

function toFix({ flight, at }: Aircraft): Fix {
  return {
    id: flight.hex,
    lon: flight.lon,
    lat: flight.lat,
    at,
    speed: (flight.speedKt ?? 0) * KNOT_MS,
    course: flight.track ?? undefined,
    moving: movesAlong(flight),
    grounded: flight.ground,
    height: flight.ground || flight.altFt === null ? undefined : flight.altFt * FOOT_M,
    climb: flight.ground || flight.altFt === null ? 0 : ((flight.vertFpm ?? 0) * FOOT_M) / 60,
  }
}

function raisedAt(map: MapLibre, pose: Pose): Raised {
  const terrain = map.getTerrain()
  const lift = terrain?.exaggeration ?? EXAGGERATION
  const surface = terrain ? (map.queryTerrainElevation([pose.lon, pose.lat]) ?? 0) : 0
  if (surface > 0) return drawnHeight(pose, { metres: surface / lift, relief: true, lift })
  const template = map.getSource<RasterDEMTileSource>('terrain-dem')?.tiles?.[0]
  const near = template && map.getZoom() >= MODELS_FROM_ZOOM && pose.height < HIGHEST_NEAR_GROUND_M
  return drawnHeight(pose, { metres: near ? lowGroundMetres(template, pose.lon, pose.lat) : 0, relief: false, lift })
}

function useFlightFeeds(on: boolean) {
  const view = useStore((s) => s.view)
  const wasDetailed = useRef(false)
  const zoom = view?.zoom ?? 0
  const detailed = zoom >= (wasDetailed.current ? DETAIL_OUT : DETAIL_IN)
  wasDetailed.current = detailed
  const cells = useMemo(() => (detailed && view ? cellsFor(view) : []), [detailed, view])

  const overview = useQuery({
    queryKey: ['flights', 'overview'],
    queryFn: ({ signal }) => getEnvelope<Flight[]>('/api/flights/overview', signal),
    enabled: on,
    staleTime: 40_000,
    refetchInterval: (query) => (query.state.data?.missing ? 20_000 : 45_000),
  })
  const near = useQueries({
    queries: cells.map((cell) => ({
      queryKey: ['flights', cell.lat, cell.lon],
      queryFn: ({ signal }: { signal: AbortSignal }) => getEnvelope<Flight[]>(`/api/flights?lat=${cell.lat}&lon=${cell.lon}`, signal),
      enabled: on,
      staleTime: 15_000,
      refetchInterval: 20_000,
      gcTime: 60_000,
    })),
  })

  const envelopes = [overview.data, ...near.map((q) => q.data)]
  const stamp = envelopes.map((e) => e?.fetchedAt ?? 0).join(',')
  useEffect(() => {
    const now = Date.now()
    for (const envelope of envelopes) {
      if (envelope) aircraft.ingest(envelope, now)
    }
  }, [stamp])

  const answered = [...near].filter((q) => q.data).sort((a, b) => b.data!.fetchedAt - a.data!.fetchedAt)[0]
  return answered ?? overview
}

function useKnownRoute(callsign?: string) {
  return useQuery({
    queryKey: ['route', callsign],
    queryFn: async ({ signal }) => {
      try {
        const res = await getJson<{ response: { flightroute?: KnownRoute } | string }>(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign!)}`, signal)
        return typeof res.response === 'object' ? (res.response.flightroute ?? null) : null
      } catch {
        return null
      }
    },
    enabled: !!callsign && /^[A-Z]{3}\d/.test(callsign),
    staleTime: 12 * 3600_000,
    gcTime: 24 * 3600_000,
    meta: { persist: true },
  })
}

function toRouteAirport(a: Airport): RouteAirport {
  return { code: a.icao_code, iata: a.iata_code, name: a.name, city: cityName(a.municipality ?? a.name), country: a.country_name ?? '', lat: a.latitude, lon: a.longitude }
}

interface Trip {
  from: RouteAirport
  to: RouteAirport
  leg: Leg
}

function asTrip(from: RouteAirport, to: RouteAirport): Trip {
  return { from, to, leg: { from: [from.lon, from.lat], to: [to.lon, to.lat] } }
}

function useTrip(flight?: Flight): Trip | undefined {
  const known = useKnownRoute(flight && !flight.route ? flight.callsign : undefined).data
  return useMemo(() => {
    if (flight?.route) return asTrip(flight.route.from, flight.route.to)
    if (!known || !flight) return undefined
    const trip = asTrip(toRouteAirport(known.origin), toRouteAirport(known.destination))
    const { total, left } = progressOf(stateOf(flight), trip.leg)
    const flown = progressOf(stateOf(flight), { from: trip.leg.to, to: trip.leg.from }).left
    return flown + left - total > Math.max(300, total * 0.25) ? undefined : trip
  }, [flight, known])
}

function stateOf(f: Flight): FlightState {
  return { at: [f.lon, f.lat], altFt: f.altFt, ground: f.ground, speedKt: f.speedKt, vertFpm: f.vertFpm }
}

function nameOf(f: Flight): string {
  return flightNumber(f.callsign) ?? f.callsign ?? f.reg ?? f.hex.toUpperCase()
}

function titleOf(f: Flight): string {
  const height = f.ground ? 'on the ground' : f.altFt !== null ? `${formatNumber(f.altFt)} ft` : ''
  return [nameOf(f), routeLabel(f), height].filter(Boolean).join(', ')
}

function FlightsLayer() {
  const on = useLayerOn('flights')
  const feed = useFlightFeeds(on)
  const version = useAircraftVersion()
  const palette = usePalette()
  const view = useStore((s) => s.view)
  const selected = useSelectedId('flights')
  const filter = useStore((s) => s.airportFilter)
  const follow = useStore((s) => s.follow)
  const map = useMap()
  const raised = useRaised(map)
  const chosen = selected ? aircraft.get(selected)?.flight : undefined
  const trip = useTrip(chosen)

  useEffect(() => {
    const now = Date.now()
    const live = aircraft.live(now)
    const kept = selected ? aircraft.get(selected) : undefined
    const all = kept && !live.includes(kept) ? [...live, kept] : live
    tracker.update(all.map(toFix), serverClock.now(now), map ? UNSEEN_PIXELS * metresPerPixel(map.getCenter().lat, map.getZoom()) : 0)
    trails.record(
      live.map(({ flight, at }) => ({ id: flight.hex, lon: flight.lon, lat: flight.lat, t: at, course: flight.ground ? null : flight.track })),
      now,
    )
  }, [version, selected])

  const models = useRef<PlaneModels | null>(null)
  const paints = useMemo(
    () => ({ air: channels(palette.v('--c-flights')), military: channels(palette.v('--c-volcanoes')), emergency: channels(palette.v('--lvl-4')), ground: channels(palette.v('--muted')) }) as Record<string, [number, number, number]>,
    [palette],
  )
  const theme = useStore((s) => s.theme)
  useEffect(() => {
    if (!map || !on || !raised) return
    const layer = new PlaneModels()
    layer.body = theme === 'dark' ? [0.86, 0.91, 0.93] : [1, 1, 1]
    map.addLayer(layer, map.getLayer('flights-ring') ? 'flights-ring' : undefined)
    models.current = layer
    return () => {
      models.current = null
      layer.leave()
      setTimeout(() => {
        if (map.style && map.getLayer(layer.id)) map.removeLayer(layer.id)
      }, LEAVE_MS)
    }
  }, [map, on, raised, theme])

  const planes = useMemo<LayerSpec[]>(() => {
    const height = raised ? ['get', 'up'] : 0
    const stands = ['any', ['==', ['get', 'tone'], 'emergency'], ['==', ['get', 'id'], selected ?? '']]
    const calmed = (full: number, calm: number) => ['case', stands, full, calm]
    const size = (scale: number) => ['interpolate', ['linear'], ['zoom'], 2, calmed(0.42 * scale, 0.34 * scale), 4.4, calmed(0.56 * scale, 0.43 * scale), 5.4, 0.63 * scale, 8, 0.82 * scale, 12, 1.05 * scale]
    const strength = ['interpolate', ['linear'], ['zoom'], 4.4, ['*', ['get', 'o'], calmed(1, CALM_OPACITY)], 5.4, ['get', 'o']]
    const flat = { 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map' }
    return [
      {
        id: 'flights-shadow',
        type: 'symbol',
        minzoom: 7,
        filter: ['==', ['get', 'role'], 'plane'],
        layout: { ...flat, 'icon-image': ['concat', ['get', 'shape'], '-shadow'], 'icon-size': size(0.9), 'icon-rotate': ['get', 'course'] },
        paint: { 'icon-opacity': raised ? ['*', 0.45, ['get', 'o']] : 0 },
      },
      {
        id: 'flights-ring',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'ring'],
        paint: { 'icon-opacity': raised ? ['step', ['zoom'], 1, MODELS_FROM_ZOOM, ['case', ['get', 'solid'], 0, 1]] : 1 },
        layout: { 'icon-image': 'ring', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-height-offset': height, 'symbol-height-anchor': 'absolute' },
      },
      {
        id: 'flights-icon',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'plane'],
        layout: {
          ...flat,
          'icon-image': ['concat', ['get', 'shape'], '-', ['get', 'tone']],
          'icon-size': size(1),
          'icon-rotate': ['get', 'course'],
          'symbol-sort-key': ['match', ['get', 'tone'], 'emergency', 3, 'military', 2, 'air', 1, 0],
          'symbol-height-offset': height,
          'symbol-height-anchor': 'absolute',
          'text-field': ['step', ['zoom'], '', 8, ['get', 'label']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': labelOffset(selected, 1.5),
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { ...labelPaint(palette), 'icon-opacity': raised ? [...strength, MODELS_FROM_ZOOM - 0.01, ['get', 'o'], MODELS_FROM_ZOOM, ['case', ['get', 'solid'], 0, ['get', 'o']]] : strength, 'text-opacity': ['get', 'o'] },
      },
    ] as LayerSpec[]
  }, [palette, raised, selected])

  const path = useMemo<LayerSpec[]>(() => {
    const color = palette.v('--c-flights')
    const round = { 'line-cap': 'round', 'line-join': 'round' }
    return [
      { id: 'flights-route', type: 'line', filter: ['==', ['get', 'role'], 'left'], layout: round, paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.75, 'line-dasharray': [0.1, 2.4] } },
      { id: 'flights-flown', type: 'line', filter: ['==', ['get', 'role'], 'flown'], layout: round, paint: { 'line-color': color, 'line-width': 1.5, 'line-opacity': 0.35 } },
      {
        id: 'flights-airport',
        type: 'symbol',
        filter: ['==', ['get', 'role'], 'airport'],
        layout: {
          'icon-image': 'airport-route',
          'icon-size': 0.5,
          'icon-allow-overlap': true,
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
          'text-offset': [0, 0.8],
          'text-anchor': 'top',
          'text-allow-overlap': true,
        },
        paint: labelPaint(palette),
      },
    ] as LayerSpec[]
  }, [palette])

  const trailLayers = useMemo<LayerSpec[]>(() => {
    const color = palette.v('--c-flights')
    return [
      {
        id: 'flights-trail',
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-width': 3.5, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(128,150,160,0)', 1, color] },
      },
    ] as LayerSpec[]
  }, [palette])

  const pushPath = useMapLayer({ owner: 'flights', sourceId: 'flights-path', layers: path, visible: on, belowCountryLabels: ['flights-route', 'flights-flown'], moving: true })
  const pushTrail = useMapLayer({ owner: 'flights', sourceId: 'flights-trail', source: { lineMetrics: true }, layers: trailLayers, visible: on, belowCountryLabels: ['flights-trail'], moving: true })
  const pushPlanes = useMapLayer({ owner: 'flights', sourceId: 'flights', layers: planes, visible: on, interactive: ['flights-icon'], belowCountryLabels: ['flights-shadow', 'flights-ring', 'flights-icon'], moving: true })

  const pace = useMemo(() => new Pace(), [])
  const shown = useRef('')
  const lag = useRef(0)
  const wakeOn = `${version}|${selected}|${filter?.code}|${trip?.to.code}|${raised}|${theme}`
  const draw = useCallback(
    (now: number) => {
      if (!map) return Infinity
      const due = shown.current !== wakeOn || pace.left(performance.now(), lag.current) === 0
      const time = serverClock.now(now)
      const zoom = map.getZoom()
      const bounds = map.getBounds()
      const padLon = (bounds.getEast() - bounds.getWest()) * 0.6
      const padLat = (bounds.getNorth() - bounds.getSouth()) * 0.6
      const features: Feature[] = []
      const solids: PlaneModel[] = []
      const inRelief = models.current !== null
      let wait = raised ? GROUND_CHECK_MS : 5000
      let longest = inRelief ? Infinity : 0
      const live = aircraft.live(now)
      const kept = selected ? aircraft.get(selected) : undefined
      if (kept && !live.includes(kept)) live.push(kept)
      for (const entry of live) {
        const f = entry.flight
        const mine = f.hex === selected
        if (!mine && filter && !servesAirport(f, filter.code)) continue
        const pose = tracker.pose(f.hex, time)
        if (!pose) continue
        const inside = pose.lon >= bounds.getWest() - padLon && pose.lon <= bounds.getEast() + padLon && pose.lat >= bounds.getSouth() - padLat && pose.lat <= bounds.getNorth() + padLat
        if (zoom > 5 && !inside && !mine) continue
        const silent = now - entry.heard
        const o = Math.min(1, pose.shownFor / FADE_IN_MS) * (silent > 45_000 ? Math.max(0.35, 1 - (silent - 45_000) / 60_000) : 1)
        const { floor, top } = raised ? raisedAt(map, pose) : { floor: 0, top: 0 }
        const at: LonLat = [pose.lon, pose.lat]
        const build = buildOf(f)
        if (inRelief && build)
          solids.push({
            lon: pose.lon,
            lat: pose.lat,
            height: top,
            floor,
            course: pose.course,
            climb: f.vertFpm && f.speedKt ? (1 - pose.landed) * Math.max(-0.35, Math.min(0.35, (f.vertFpm / (f.speedKt * 101.27)) * 2)) : 0,
            build,
            color: paints[planeTone(f)] ?? paints.air,
            pixels: mine ? CHOSEN_MODEL_PIXELS : MODEL_PIXELS,
            opacity: o,
          })
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: at },
          properties: { id: f.hex, role: 'plane', shape: planeShape(f), tone: planeTone(f), course: pose.course, up: top, solid: build !== undefined, o: Math.round(o * 100) / 100, label: nameOf(f), title: titleOf(f) },
        })
        if (pose.shownFor < FADE_IN_MS) wait = Math.min(wait, 50)
        if (pose.age < 120_000) {
          wait = Math.min(wait, frameInterval(pose.pace, pose.lat, zoom))
          longest = Math.min(longest, mine && !build ? 0 : frameInterval(pose.pace, pose.lat, zoom, LAG_PIXELS))
        }
        if (mine && due) {
          features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { role: 'ring', up: top, solid: build !== undefined } })
          const trail = trailLine(trails.get(f.hex), at, time - TRAIL_MS)
          pushTrail({ type: 'FeatureCollection', features: trail.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: trail }, properties: {} }] : [] })
          const lines: Feature[] = []
          if (trip) {
            lines.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: greatCircle(trip.leg.from, at, 32) }, properties: { role: 'flown' } })
            lines.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: greatCircle(at, trip.leg.to, 48) }, properties: { role: 'left' } })
            for (const a of [trip.from, trip.to]) lines.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [a.lon, a.lat] }, properties: { role: 'airport', label: a.iata ?? a.code } })
          }
          pushPath({ type: 'FeatureCollection', features: lines })
        }
      }
      models.current?.set(solids)
      lag.current = longest
      if (!due) return Math.max(FASTEST_FRAME_MS, Math.min(wait, pace.left(performance.now(), lag.current)))
      if (!kept) {
        pushTrail({ type: 'FeatureCollection', features: [] })
        pushPath({ type: 'FeatureCollection', features: [] })
      }
      pushPlanes({ type: 'FeatureCollection', features })
      shown.current = wakeOn
      if (longest > 0 && wait < 1000) pace.pushed(performance.now())
      return Math.max(FASTEST_FRAME_MS, wait)
    },
    [map, selected, filter, trip, paints, raised, pushPath, pushTrail, pushPlanes, pace, wakeOn],
  )
  useMotionLoop(on, draw, wakeOn, true)

  const selection = useStore((s) => s.selection)
  useEffect(() => {
    if (!map || !selected || selection?.kind !== 'item') return
    const pose = tracker.pose(selected, serverClock.now())
    if (pose) settle(selection, [pose.lon, pose.lat])
  }, [map, selection, selected, version])

  useEffect(() => {
    if (!map || follow !== 'on' || !selected) return
    camera.follow(
      () => {
        const pose = tracker.pose(selected, serverClock.now())
        if (!pose) return undefined
        const { floor, top } = raisedAt(map, pose)
        return { at: [pose.lon, pose.lat], course: pose.course, up: top - floor }
      },
      () => useStore.getState().tilted,
      () => useStore.getState().setFollow('paused'),
    )
    return () => camera.stopFollowing()
  }, [map, follow, selected])

  const now = useNow(10_000)
  const inView = useMemo(() => {
    const live = aircraft.live(now).filter(({ flight }) => !filter || servesAirport(flight, filter.code))
    if (!view) return live.length
    const [w, s, e, n] = view.bounds
    return live.filter(({ flight: f }) => f.lat >= s && f.lat <= n && f.lon >= w && f.lon <= e).length
  }, [version, view, filter, now])

  useLayerStatus('flights', on, feed, {
    count: feed.data ? inView : undefined,
    note: filter ? `in view to or from ${filter.label}` : 'in view',
    staleAfterMs: 100_000,
  })
  return null
}

const phaseText: Record<Phase, (trip?: Trip) => string> = {
  ground: () => 'On the ground',
  climbing: (t) => (t ? `Climbing out of ${t.from.city}` : 'Climbing'),
  cruising: (t) => (t ? `On the way to ${t.to.city}` : 'Cruising'),
  descending: (t) => (t ? `Descending into ${t.to.city}` : 'Descending'),
  flying: () => 'In the air',
}

function nowText(f: Flight, trip?: Trip): string {
  return stillText(f) ?? phaseText[phaseOf(stateOf(f), trip?.leg)](trip)
}

function TripBlock({ trip, flight, lost }: { trip: Trip; flight: Flight; lost: boolean }) {
  const now = useNow(1000)
  const pose = tracker.pose(flight.hex, serverClock.now(now))
  const state: FlightState = { ...stateOf(flight), at: pose ? [pose.lon, pose.lat] : [flight.lon, flight.lat] }
  const { left, share } = progressOf(state, trip.leg)
  const minutes = lost ? undefined : minutesLeft(state, trip.leg, planeShape(flight))
  let lands: number | undefined
  if (minutes !== undefined) {
    lands = smoothArrival(arrivals.get(flight.hex), now + minutes * 60_000)
    if (arrivals.size > 200) arrivals.clear()
    arrivals.set(flight.hex, lands)
  }
  const there = lands === undefined ? undefined : clockThere(lands, trip.to)
  const shown = lands === undefined ? undefined : Math.max(1, Math.round((lands - now) / 60_000))

  return (
    <div className={styles.trip}>
      <div className={styles.ends}>
        <span className={styles.end}>
          <span className={styles.code}>{trip.from.iata ?? trip.from.code}</span>
          <span className={styles.city}>{trip.from.city}</span>
        </span>
        <span className={styles.line} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Share of the route flown">
          <span className={styles.done} style={{ transform: `scaleX(${share})` }} />
          <span className={styles.plane} style={{ left: `${share * 100}%` }}>
            <AirplaneTilt size={18} weight="fill" aria-hidden="true" />
          </span>
        </span>
        <span className={styles.end} data-side="to">
          <span className={styles.code}>{trip.to.iata ?? trip.to.code}</span>
          <span className={styles.city}>{trip.to.city}</span>
        </span>
      </div>
      <p className={styles.lands}>
        {minutes === 0 ? (
          <strong>Landing now</strong>
        ) : shown !== undefined && lands !== undefined ? (
          <>
            Lands in about <strong className="num">{durationText(shown)}</strong>
            <span className={styles.soft}>
              , around <span className="num">{clockAt(lands, arrivalZone(trip.to, homeZone))}</span>
              {there && (
                <>
                  , <span className="num">{there}</span> there
                </>
              )}
            </span>
          </>
        ) : (
          <span className={styles.soft}>
            <span className="num">{formatNumber(Math.round(left))}</span> km from {trip.to.city}
          </span>
        )}
      </p>
    </div>
  )
}

function wentQuiet(f: Flight): string {
  return f.ground || (f.altFt !== null && f.altFt < 6000) ? 'It has probably landed.' : 'It has probably left receiver range.'
}

function usePhoto(hex: string) {
  return useQuery({
    queryKey: ['photo', hex],
    queryFn: ({ signal }) => getEnvelope<PhotoInfo | null>(`/api/flights/photo?hex=${hex}`, signal),
    enabled: !hex.startsWith('~'),
    staleTime: 24 * 3600_000,
    meta: { persist: true },
  })
}

function PositionRow({ hex, at }: { hex: string; at: number }) {
  const now = useNow(2000)
  const pose = tracker.pose(hex, serverClock.now(now))
  if (!pose) return null
  return (
    <span className="num">
      {formatCoord(pose.lat, pose.lon)}, heard {formatAgo(at, serverClock.now(now))}
    </span>
  )
}

function FlightDetail({ id }: { id: string }) {
  useAircraftVersion()
  const now = useNow(5000)
  const on = useLayerOn('flights')
  const status = useStore((s) => s.status.flights?.state)
  const follow = useStore((s) => s.follow)
  const setFollow = useStore((s) => s.setFollow)
  const tilted = useStore((s) => s.tilted)
  const setTilted = useStore((s) => s.setTilted)
  const [waited, setWaited] = useState(false)
  const entry = aircraft.get(id)
  const trip = useTrip(entry?.flight)
  const pic = usePhoto(id).data?.items

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), status === 'ready' ? 2500 : 12_000)
    return () => clearTimeout(timer)
  }, [status])

  if (!entry) return <Gone layer="flights" loading={on && !waited && status !== 'error'} what="The signal of this aircraft is not received now." />
  const f = entry.flight
  const lost = aircraft.isLost(entry, now)
  const number = flightNumber(f.callsign)
  const airline = f.callsign ? airlineName(f.callsign) : undefined
  const km = f.speedKt !== undefined ? Math.round(f.speedKt * 1.852) : undefined
  const lands = arrivals.get(f.hex)
  const glance = f.ground
    ? undefined
    : [
        trip && lands && lands > now ? `Lands in ${durationText(Math.max(1, Math.round((lands - now) / 60_000)))}` : undefined,
        f.altFt === null ? undefined : `${formatNumber(f.altFt)} ft`,
        km === undefined ? undefined : `${formatNumber(km)} km/h`,
      ]
        .filter(Boolean)
        .join(', ')
  const climb = f.vertFpm && Math.abs(f.vertFpm) > 100 ? f.vertFpm : 0

  return (
    <>
      <DetailHeader layer="flights" traits={{ shape: planeShape(f), tone: planeTone(f) }} kind={trip ? `Flight to ${trip.to.city}` : undefined} title={nameOf(f)} subtitle={[airline, typeLabel(f.type)].filter(Boolean).join(', ') || 'Unknown aircraft'} glance={lost ? undefined : glance} />
      {distressOf(f) && <Notice tone="danger">{distressOf(f)}.</Notice>}
      {lost && <Notice>Signal lost {formatAgo(entry.heard, now)}. {wentQuiet(f)}</Notice>}
      {trip ? <TripBlock trip={trip} flight={f} lost={lost} /> : <p className={styles.soft}>{nowText(f)}. The route of this flight is not known.</p>}
      {!lost && (
        <Actions>
          <ActionButton primary pressed={follow === 'on'} onClick={() => setFollow(follow === 'on' ? 'off' : 'on')}>
            <AirplaneTilt size={18} weight="bold" aria-hidden="true" />
            {follow === 'on' ? 'Stop following' : 'Follow'}
          </ActionButton>
          <ActionButton
            pressed={tilted && follow === 'on'}
            onClick={() => {
              const ride = !(tilted && follow === 'on')
              setTilted(ride)
              if (ride) setFollow('on')
            }}
          >
            <Cube size={18} weight="bold" aria-hidden="true" />
            {tilted && follow === 'on' ? 'Leave the ride' : 'Ride along in 3D'}
          </ActionButton>
        </Actions>
      )}
      <Stats
        items={[
          { label: 'Altitude', value: f.ground ? 'Ground' : f.altFt !== null ? formatNumber(f.altFt) : 'Unknown', unit: f.ground || f.altFt === null ? undefined : 'ft', sub: f.altFt && !f.ground ? `${formatNumber(Math.round(f.altFt * FOOT_M))} m` : undefined },
          { label: 'Speed', value: km !== undefined ? formatNumber(km) : 'Unknown', unit: km !== undefined ? 'km/h' : undefined, sub: f.speedKt !== undefined ? `${f.speedKt} kt` : undefined },
          { label: 'Climb', value: climb ? `${climb > 0 ? '+' : '−'}${formatNumber(Math.abs(climb))}` : f.ground ? 'None' : typeof f.vertFpm === 'number' ? 'Level' : 'Unknown', unit: climb ? 'ft/min' : undefined },
        ]}
      />
      {pic && <Photo src={pic.src} width={pic.width} height={pic.height} alt={`Photo of ${f.reg ?? 'this aircraft'}`} credit={<a href={pic.link} target="_blank" rel="noreferrer noopener">{pic.photographer}, Planespotters<NewTabNote /></a>} />}
      <Facts
        rows={[
          ['Now', nowText(f, trip)],
          ['From', trip ? `${trip.from.name}, ${countryName(trip.from.country)}` : undefined],
          ['To', trip ? `${trip.to.name}, ${countryName(trip.to.country)}` : undefined],
          ['Operator', f.military ? 'Military' : undefined],
          ['Position', <PositionRow hex={f.hex} at={entry.at} />],
        ]}
      />
      <More label="Technical details">
        <Facts
          rows={[
            ['Callsign', number ? f.callsign : undefined],
            ['Registration', f.reg],
            ['Type code', f.type],
            ['Heading', typeof f.track === 'number' ? <span className="num">{Math.round(f.track)}°</span> : undefined],
            ['Squawk', f.squawk],
            ['ICAO address', f.hex.toUpperCase()],
          ]}
        />
      </More>
      <Section>
        <ExternalLink href={`https://adsb.lol/?icao=${f.hex}`}>Full history on adsb.lol</ExternalLink>
        {f.callsign && <ExternalLink href={`https://www.flightaware.com/live/flight/${encodeURIComponent(f.callsign)}`}>Schedule on FlightAware</ExternalLink>}
        {trip && <p className={styles.soft}>The route is the usual one for this flight number, and the arrival is an estimate from its position and speed.</p>}
      </Section>
    </>
  )
}

export const flightsModule = { Layer: FlightsLayer, Detail: FlightDetail }
