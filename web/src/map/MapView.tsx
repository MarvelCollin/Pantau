import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Map as MapLibre, setWorkerUrl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { lookOf } from '../layers/looks'
import { prefersReducedMotion } from '../lib/motion'
import { useCovered } from '../panel/useCovered'
import { useStore, type Pick } from '../state/store'
import { MapTooltip, type TooltipState } from '../ui/MapTooltip'
import { readAddress, writeAddress } from './address'
import { applyBasemap, buildStyle } from './basemap'
import { INDONESIA, MAX_ZOOM, MIN_ZOOM, camera } from './camera'
import { FrameRate } from './frameRate'
import { MapContext, interactiveLayers } from './context'
import { settle } from './focus'
import { heldFont } from './fonts'
import { registerIcons } from './icons'
import { emptyCollection } from './useMapLayer'
import { useRimLift } from './useRimLift'
import styles from './MapView.module.css'

setWorkerUrl(workerUrl)

const TERRAIN_ZOOM = 7.5
const TERRAIN_PITCH = 20
const HORIZON_ZOOM = 6
const TERRAIN_LIFT = 1.35
const ORBIT_LIFT = 1.9
const MAX_PITCH = 80
const TERRAIN_WARM_MS = 2000
const DRAPE_TILE = 512
const DRAPE_FINE = 1.5
const ADDRESS_REST_MS = 250
const SMALL_NAMES = ['label_village', 'label_other', 'label_town']
const SLOW_FRAME_MS = 40
const SLOW_ORBIT_MS = 80
const RELIEF_TRIES = 3
const MAX_PICKS = 8
const VIEW_EVERY_MS = 1000
const DOUBLE_TAP_MS = 260
const MAX_LOST = 200
const INTRO_WAIT_MS = 4000
const HOME = new URL(import.meta.env.BASE_URL, location.href).href

interface TileAt {
  x: number
  y: number
  z: number
}

interface Hit extends Pick {
  distance: number
  opens?: { at: [number, number]; zoom: number }
}

function hitsAt(map: MapLibre, e: MapMouseEvent, reach: number): Hit[] {
  const ids = [...interactiveLayers.keys()].filter((id) => map.getLayer(id))
  if (ids.length === 0) return []
  const { x, y } = e.point
  const features = map.queryRenderedFeatures(
    [
      [x - reach, y - reach],
      [x + reach, y + reach],
    ],
    { layers: ids },
  )
  const found = new Map<string, Hit>()
  for (const feature of features) {
    const layer = interactiveLayers.get(feature.layer.id)
    const id = feature.properties?.id
    if (!layer || id === undefined) continue
    let distance = reach / 2
    if (feature.geometry.type === 'Point' && map.getPitch() < 5) {
      const at = map.project(feature.geometry.coordinates as [number, number])
      distance = Math.hypot(at.x - x, at.y - y)
    }
    const zoom = feature.properties?.opens
    const opens = zoom && feature.geometry.type === 'Point' ? { at: feature.geometry.coordinates as [number, number], zoom: Number(zoom) } : undefined
    const key = `${layer}:${id}`
    const known = found.get(key)
    if (!known || known.distance > distance) found.set(key, { kind: 'item', layer, id: String(id), title: String(feature.properties?.title ?? id), look: lookOf(layer, feature.properties), ...(layer === 'reports' ? { at: feature.properties?.at } : {}), ...(opens ? { opens } : {}), distance })
  }
  return [...found.values()].sort((a, b) => a.distance - b.distance)
}

const openedAt = readAddress(location.hash)

function touchLike(event: MouseEvent): boolean {
  return (event as PointerEvent).pointerType === 'touch' || matchMedia('(pointer: coarse)').matches
}

function tapEmpty(lon: number, lat: number) {
  const { selection, picks, select, follow } = useStore.getState()
  if (follow === 'on' || camera.justStopped) return
  camera.touched = !camera.onStage
  if (selection?.kind === 'item' || picks.length > 0) select(null)
  else select({ kind: 'point', lat, lon })
}

function handleTap(map: MapLibre, e: MapMouseEvent) {
  const touch = touchLike(e.originalEvent)
  const found = hitsAt(map, e, touch ? 22 : 9)
  if (found[0]?.opens) return void camera.go(found[0].opens.at, found[0].opens.zoom)
  const hits = found.filter((h) => !h.opens)
  const store = useStore.getState()
  if (hits.length === 0) {
    const { lng, lat } = e.lngLat.wrap()
    return window.setTimeout(() => tapEmpty(lng, lat), DOUBLE_TAP_MS)
  }
  const near = hits.filter((h) => h.distance <= hits[0].distance + (touch ? 9 : 4))
  if (near.length === 1) store.select({ kind: 'item', layer: near[0].layer, id: near[0].id })
  else if (map.getZoom() < 12 && (near.length > MAX_PICKS || (near.length > 3 && near.every((h) => h.layer === near[0].layer && h.layer !== 'volcanoes')))) camera.go([e.lngLat.lng, e.lngLat.lat], map.getZoom() + 2.5)
  else store.offer(near.slice(0, MAX_PICKS), e.lngLat.wrap().toArray())
}

export function MapView({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibre | null>(null)
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const theme = useStore((s) => s.theme)
  const tilted = useStore((s) => s.tilted)

  useEffect(() => {
    if (!container.current) return
    const from = openedAt
    const instance = new MapLibre({
      container: container.current,
      style: buildStyle(useStore.getState().theme),
      center: from?.center ?? [118, -2.5],
      zoom: from?.zoom ?? 3,
      bearing: from?.bearing ?? 0,
      pitch: from?.pitch ?? 0,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      maxPitch: MAX_PITCH,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: Math.min(devicePixelRatio, 2),
      transformRequest: (url, type) => ({ url: (type === 'Glyphs' && heldFont(url, HOME)) || url }),
    })
    instance.touchZoomRotate.disableRotation()
    camera.attach(instance)
    camera.roams = () => useStore.getState().enabled.includes('satellites')
    if (import.meta.env.DEV) Object.assign(window, { pantauMap: instance, pantauStore: useStore, pantauCamera: camera })
    const stand = () => {
      camera.fit(INDONESIA, 0)
      if (!useStore.getState().selection && !prefersReducedMotion()) camera.stepBack(0.9)
      camera.unused = true
    }
    if (from) camera.hold(from.center)
    else stand()

    let publishedAt = 0
    let publishTimer = 0
    const publish = () => {
      publishedAt = performance.now()
      const b = instance.getBounds()
      const c = instance.getCenter()
      useStore.getState().setView({ center: [c.lng, c.lat], zoom: instance.getZoom(), bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], share: camera.countryShare })
    }
    let addressTimer = 0
    const writeSoon = () => {
      clearTimeout(addressTimer)
      addressTimer = window.setTimeout(
        () => {
          addressTimer = 0
          if (camera.unused) return
          if (camera.gliding || instance.isMoving()) return writeSoon()
          const { lng, lat } = instance.getCenter()
          const url = location.pathname + location.search + writeAddress({ center: [lng, lat], zoom: instance.getZoom(), bearing: instance.getBearing(), pitch: instance.getPitch() })
          history.replaceState(history.state, '', url)
        },
        ADDRESS_REST_MS,
      )
    }
    const publishSoon = () => {
      clearTimeout(publishTimer)
      const wait = camera.gliding ? VIEW_EVERY_MS - (performance.now() - publishedAt) : 0
      if (wait <= 0) publish()
      else publishTimer = window.setTimeout(publish, wait)
    }

    let terrainOff = false
    let slowSpells = 0
    const retryTerrain = () => {
      if (slowSpells < RELIEF_TRIES) terrainOff = false
    }
    const stopRetrying = useStore.subscribe((now, before) => {
      if ((now.orbiting && !before.orbiting) || (now.follow === 'on' && before.follow !== 'on')) retryTerrain()
    })
    let styled = false
    let raisedAt = 0
    const raise = (exaggeration: number) => {
      if (!instance.getTerrain()) raisedAt = performance.now()
      instance.setTerrain({ source: 'terrain-dem', exaggeration })
      const drape = (instance as unknown as { painter: { renderToTexture: { rttSize: number } | null } }).painter.renderToTexture
      if (drape) drape.rttSize = DRAPE_TILE * (instance.getPixelRatio() > 1 ? DRAPE_FINE : 1)
    }
    camera.heightsReady = () => terrainOff || (!!camera.stand && !!instance.queryTerrainElevation(camera.stand) && instance.isSourceLoaded('terrain-dem'))
    const updateTerrain = () => {
      if (!styled) return
      const tilted = instance.getPitch() > TERRAIN_PITCH && instance.getZoom() >= TERRAIN_ZOOM
      if (!tilted) retryTerrain()
      const wanted = !terrainOff && tilted
      const has = !!instance.getTerrain()
      const lift = useStore.getState().orbiting ? ORBIT_LIFT : (instance.getTerrain()?.exaggeration ?? TERRAIN_LIFT)
      if (wanted && instance.getTerrain()?.exaggeration !== lift) raise(lift)
      else if (!wanted && has && !instance.isMoving()) instance.setTerrain(null)
    }

    const rate = new FrameRate()
    let watched = 0
    let lastFrame = 0
    const underWay = () => !!instance.getTerrain() && (camera.gliding || instance.isMoving())
    const watchFrame = (now: number) => {
      watched = 0
      if (!underWay()) return
      if (now - raisedAt < TERRAIN_WARM_MS) rate.clear()
      const mean = lastFrame > 0 ? rate.add(now - lastFrame) : undefined
      lastFrame = now
      if (!terrainOff && mean !== undefined && mean > (instance.getTerrain()?.exaggeration === ORBIT_LIFT ? SLOW_ORBIT_MS : SLOW_FRAME_MS)) {
        terrainOff = true
        slowSpells++
        updateTerrain()
      }
      watched = requestAnimationFrame(watchFrame)
    }
    const watchFrames = () => {
      if (watched || terrainOff || !underWay()) return
      lastFrame = 0
      watched = requestAnimationFrame(watchFrame)
    }

    let introTimer = 0
    const intro = () => {
      clearTimeout(introTimer)
      instance.off('load', intro)
      const { selection, tilted } = useStore.getState()
      if (!camera.unused || selection) return
      camera.fit(INDONESIA, 1500)
      if (tilted) camera.tilt(true)
    }
    const open = () => {
      if (camera.unused && !useStore.getState().selection) stand()
      publish()
      if (from && from.pitch > 12) useStore.setState({ tilted: true, bearing: from.bearing })
      if (from) return
      instance.on('load', intro)
      introTimer = window.setTimeout(intro, INTRO_WAIT_MS)
    }
    let opened = false
    let graphicsLost = false
    instance.on('webglcontextlost', () => {
      graphicsLost = true
      styled = false
      setTooltip(null)
      setMap(null)
    })
    instance.on('style.load', () => {
      if (graphicsLost) {
        graphicsLost = false
        instance.setStyle(buildStyle(useStore.getState().theme), { diff: false })
        return
      }
      registerIcons(instance)
      instance.addSource('selection', { type: 'geojson', data: emptyCollection })
      styled = true
      updateTerrain()
      setMap(instance)
      if (!opened) open()
      opened = true
    })
    instance.on('moveend', () => {
      publishSoon()
      if (!camera.gliding || !addressTimer) writeSoon()
      updateTerrain()
      container.current?.toggleAttribute('data-horizon', instance.getZoom() >= HORIZON_ZOOM && instance.getPitch() > TERRAIN_PITCH)
    })
    instance.on('rotateend', () => {
      const bearing = Math.round(instance.getBearing())
      if (useStore.getState().bearing !== bearing) useStore.setState({ bearing })
    })
    instance.on('pitchend', () => {
      const on = instance.getPitch() > 12
      if (useStore.getState().tilted !== on) useStore.setState({ tilted: on })
    })
    instance.on('render', watchFrames)

    const lostTiles = new Map<string, TileAt[]>()
    instance.on('error', (e: object) => {
      const { sourceId, tile } = e as { sourceId?: string; tile?: { tileID: { canonical: TileAt } } }
      if (!sourceId || !tile || sourceId.startsWith('radar-')) return
      const { x, y, z } = tile.tileID.canonical
      lostTiles.set(sourceId, [...(lostTiles.get(sourceId) ?? []), { x, y, z }].slice(-MAX_LOST))
    })
    const reloadLost = () => {
      if (!styled) return
      for (const [id, tiles] of lostTiles) if (instance.getSource(id)) instance.refreshTiles(id, tiles)
      lostTiles.clear()
    }
    window.addEventListener('online', reloadLost)

    const hover = matchMedia('(hover: hover)').matches
    instance.on('mousemove', (e: MapMouseEvent) => {
      if (!hover) return
      const hit = hitsAt(instance, e, 7)[0]
      instance.getCanvas().style.cursor = hit ? 'pointer' : ''
      setTooltip(hit ? { x: e.point.x, y: e.point.y, text: hit.title } : null)
    })
    instance.on('mouseout', () => setTooltip(null))
    instance.on('movestart', () => setTooltip(null))
    let emptyTap: number | undefined
    instance.on('click', (e: MapMouseEvent) => {
      clearTimeout(emptyTap)
      setTooltip(null)
      emptyTap = handleTap(instance, e)
    })
    instance.on('dblclick', () => clearTimeout(emptyTap))
    instance.on('zoomstart', () => clearTimeout(emptyTap))

    return () => {
      clearTimeout(introTimer)
      clearTimeout(publishTimer)
      clearTimeout(addressTimer)
      clearTimeout(emptyTap)
      window.removeEventListener('online', reloadLost)
      setMap(null)
      cancelAnimationFrame(watched)
      stopRetrying()
      camera.detach()
      instance.remove()
    }
  }, [])

  const appliedTheme = useRef(theme)
  useEffect(() => {
    if (!map || appliedTheme.current === theme) return
    appliedTheme.current = theme
    applyBasemap(map, theme)
    registerIcons(map)
  }, [map, theme])

  useEffect(() => {
    if (!map) return
    map.addLayer({
      id: 'selection-ring',
      type: 'symbol',
      source: 'selection',
      metadata: { pantau: 'selection' },
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-size': ['coalesce', ['get', 'size'], 1],
        'icon-anchor': ['match', ['get', 'icon'], 'pin-pin', 'bottom', 'center'],
        'icon-allow-overlap': true,
      },
    })
  }, [map])

  const orbiting = useStore((s) => s.orbiting !== null)
  useEffect(() => {
    if (map?.getLayer('selection-ring')) map.setLayoutProperty('selection-ring', 'visibility', orbiting ? 'none' : 'visible')
    for (const id of SMALL_NAMES) if (map?.getLayer(id)) map.setLayoutProperty(id, 'visibility', orbiting ? 'none' : 'visible')
  }, [map, orbiting])

  useRimLift(map)
  const covered = useCovered()

  const knownTilt = useRef(tilted)
  useEffect(() => {
    if (!map) return
    if (knownTilt.current === tilted) return
    knownTilt.current = tilted
    if (tilted && useStore.getState().orbiting !== null) return
    if (map.getPitch() > 12 !== tilted) camera.tilt(tilted)
  }, [map, tilted])

  const spot = useStore((s) => (s.picks.length > 0 ? s.spot : null))
  const selection = useStore((s) => s.selection)
  useEffect(() => {
    if (!map || selection?.kind === 'item') return
    const source = map.getSource('selection') as GeoJSONSource | undefined
    if (!selection) {
      source?.setData(spot ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: spot }, properties: { icon: 'ring' } }] } : emptyCollection)
      camera.release()
      return
    }
    source?.setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [selection.lon, selection.lat] }, properties: { icon: 'pin-pin' } }],
    })
    settle(selection, [selection.lon, selection.lat])
  }, [map, selection, spot])

  return (
    <div className={styles.wrap} inert={covered.map}>
      <div ref={container} className={styles.map} role="region" aria-label="Map of Indonesia" />
      <MapContext.Provider value={map}>{children}</MapContext.Provider>
      {tooltip && <MapTooltip {...tooltip} />}
    </div>
  )
}
