import { useMemo, useState } from 'react'
import type { FeatureCollection } from 'geojson'
import { formatCoord, niceName } from '../lib/format'
import { distanceKm } from '../lib/geo'
import { dotLayers } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn } from '../state/store'
import { CameraPlayer, type PlayState } from '../ui/CameraPlayer'
import { DetailHeader, ExternalLink, Facts, Gone, Section } from '../ui/Detail'
import { Nearby } from '../ui/Nearby'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface Camera {
  id: string
  source: 'Bina Marga' | 'LTA Singapore' | 'Jogja City'
  name: string
  area?: string
  lat: number
  lon: number
  kind: 'hls' | 'youtube' | 'image'
  online: boolean
  image?: string
  page?: string
  stream?: string
  note?: string
}

const operators: Record<Camera['source'], string> = {
  'Bina Marga': 'Ministry of Public Works, Bina Marga',
  'Jogja City': 'Yogyakarta City Government',
  'LTA Singapore': 'Land Transport Authority, Singapore',
}

export function useCameras(enabled = true) {
  return useEnvelope<Camera[]>({ key: 'cameras', path: '/api/cameras', enabled, staleMs: 4 * 60_000, pollMs: 5 * 60_000 })
}

function CamerasLayer() {
  const on = useLayerOn('cameras')
  const query = useCameras(on)
  const palette = usePalette()
  const items = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      items && {
        type: 'FeatureCollection',
        features: items.map((c) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
          properties: { id: c.id, state: c.online ? 'on' : 'off', title: `${c.name}${c.online ? '' : ', offline'}` },
        })),
      },
    [items],
  )

  const specs = useMemo<LayerSpec[]>(
    () => [
      ...dotLayers(
        {
          id: 'cameras-dot',
          radius: ['interpolate', ['linear'], ['zoom'], 3, 2.4, 7, 5],
          color: ['match', ['get', 'state'], 'on', palette.v('--c-cameras'), palette.v('--muted')],
          opacity: ['match', ['get', 'state'], 'on', 1, 0.4],
          sortKey: ['match', ['get', 'state'], 'on', 1, 0],
        },
        palette,
      ).map((layer) => ({ ...layer, maxzoom: 7 }) as LayerSpec),
      {
        id: 'cameras-icon',
        type: 'symbol',
        minzoom: 7,
        layout: {
          'icon-image': ['concat', 'camera-', ['get', 'state']],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 7, 0.58, 12, 0.95],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['match', ['get', 'state'], 'on', 1, 0],
        },
        paint: { 'icon-opacity': ['match', ['get', 'state'], 'on', 1, 0.6] },
      } as LayerSpec,
    ],
    [palette],
  )

  useMapLayer({ owner: 'cameras', sourceId: 'cameras', layers: specs, data, visible: on, interactive: ['cameras-dot', 'cameras-icon'], belowLabels: 'dots' })
  useLayerStatus('cameras', on, query, { count: items?.filter((c) => c.online).length, note: `of ${items?.length ?? 0} online`, staleAfterMs: 15 * 60_000 })
  return null
}

const NEAR_KM = 50

const playWords: Record<PlayState, string> = {
  loading: 'Listed as online, connecting',
  waiting: 'Listed as online, not playing yet',
  playing: 'Online',
  failed: 'Listed as online, but not answering',
}

function CameraDetail({ id }: { id: string }) {
  const { data } = useCameras()
  const [play, setPlay] = useState<PlayState>('loading')
  const c = data?.items.find((i) => i.id === id)
  if (!c) return <Gone layer="cameras" loading={data ? false : undefined} />
  const near = (data?.items ?? [])
    .filter((o) => o.id !== c.id && o.online)
    .map((o) => ({ o, km: distanceKm([o.lon, o.lat], [c.lon, c.lat]) }))
    .filter(({ km }) => km <= NEAR_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 5)

  return (
    <>
      <DetailHeader layer="cameras" traits={{ state: c.online ? 'on' : 'off' }} title={niceName(c.name)} subtitle={[c.area, c.source].filter(Boolean).join(', ')} />
      <CameraPlayer key={c.id} id={c.id} title={c.name} online={c.online} image={c.image} page={c.page} stream={c.stream} onStateChange={setPlay} />
      <Facts
        rows={[
          ['Status', c.online ? playWords[play] : 'Offline'],
          ['Run by', operators[c.source]],
          ['Location', <span className="num">{formatCoord(c.lat, c.lon)}</span>],
        ]}
      />
      <Nearby title="Nearest working cameras" layer="cameras" items={near.map(({ o, km }) => ({ id: o.id, label: niceName(o.name), sub: km < 0.1 ? 'at the same place' : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away` }))} />
      {c.page && (
        <Section>
          <ExternalLink href={c.page}>Operator page</ExternalLink>
        </Section>
      )}
    </>
  )
}

export const camerasModule = { Layer: CamerasLayer, Detail: CameraDetail }
