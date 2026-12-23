import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import { formatAgo, formatCoord, formatNumber, plural } from '../lib/format'
import { distanceKm, type LonLat } from '../lib/geo'
import { dateAt, zoneAt } from '../lib/time'
import { dotLayers } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Notice, Section, StaleNote } from '../ui/Detail'
import { Nearby } from '../ui/Nearby'
import { hotspotKey } from './facts'
import { industryOf, isFire } from './hotspots'
import { missingText } from './missing'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export type Place = [village: string, district: string, regency: string, province: string]

export type KarhutlaHotspot = [
  lat: number,
  lon: number,
  confidence: 'l' | 'm' | 'h',
  satellite: 'm' | 's' | 'n' | 'n21',
  time: number,
  place: number,
  detections: number,
  volcano?: string | null,
  industry?: string | null,
]

export interface NearVolcano {
  name: string
  level: number
  lat: number
  lon: number
}

export interface Karhutla {
  places: Place[]
  hotspots: KarhutlaHotspot[]
  volcanoes?: Record<string, NearVolcano>
}

const confidenceNames = { l: 'Low', m: 'Medium', h: 'High' }

const satelliteNames = { m: 'Terra or Aqua, MODIS', s: 'Suomi NPP, VIIRS', n: 'NOAA-20, VIIRS', n21: 'NOAA-21, VIIRS' }

export function useKarhutla(enabled = true) {
  return useEnvelope<Karhutla>({ key: 'karhutla', path: '/api/karhutla', enabled, staleMs: 15 * 60_000, pollMs: 15 * 60_000 })
}

function confOf(h: KarhutlaHotspot) {
  return isFire(h) ? h[2] : 'v'
}

function placeLabel(place: Place | undefined) {
  return place?.find(Boolean) ?? 'Indonesia'
}

function KarhutlaLayer() {
  const on = useLayerOn('karhutla')
  const query = useKarhutla(on)
  const palette = usePalette()
  const payload = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      payload && {
        type: 'FeatureCollection',
        features: payload.hotspots.map((h) => {
          const place = payload.places[h[5]]
          const volcano = h[7] ? payload.volcanoes?.[h[7]] : undefined
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [h[1], h[0]] },
            properties: {
              id: hotspotKey(h),
              conf: confOf(h),
              rank: !isFire(h) ? -1 : h[2] === 'h' ? 2 : h[2] === 'm' ? 1 : 0,
              title: volcano
                ? `Volcano heat on ${volcano.name}`
                : industryOf(h)
                ? `Industrial heat, ${industryOf(h)}`
                : `Hotspot in ${placeLabel(place)}${place?.[2] ? `, ${place[2]}` : ''}, ${confidenceNames[h[2]].toLowerCase()} confidence`,
            },
          }
        }),
      },
    [payload],
  )

  const specs = useMemo<LayerSpec[]>(() => {
    const byConfidence = (high: number, medium: number, low: number) => ['match', ['get', 'conf'], 'h', high, 'm', medium, low]
    return [
      {
        id: 'karhutla-glow',
        type: 'circle',
        filter: ['==', ['get', 'conf'], 'h'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 9, 9, 26],
          'circle-color': palette.v('--lvl-4'),
          'circle-blur': 1,
          'circle-opacity': 0.3,
        },
      } as LayerSpec,
      ...dotLayers(
        {
          id: 'karhutla-dot',
          radius: ['interpolate', ['linear'], ['zoom'], 3, byConfidence(3.4, 2.4, 1.8), 9, byConfidence(9, 7, 5.5)],
          color: ['match', ['get', 'conf'], 'h', palette.v('--lvl-4'), 'm', palette.v('--lvl-3'), 'v', palette.v('--muted'), palette.v('--lvl-2')],
          sortKey: ['get', 'rank'],
        },
        palette,
      ),
    ]
  }, [palette])

  useMapLayer({ owner: 'karhutla', sourceId: 'karhutla', layers: specs, data, visible: on, interactive: ['karhutla-dot'], belowLabels: 'dots' })

  const counts = useMemo(() => {
    const fires = payload?.hotspots.filter(isFire)
    return fires && { all: fires.length, high: fires.filter((h) => h[2] === 'h').length }
  }, [payload])
  useLayerStatus('karhutla', on, query, {
    count: counts?.all,
    note: counts ? `hotspots in 24 hours, ${formatNumber(counts.high)} sure` : undefined,
    staleAfterMs: 2 * 3600_000,
  })
  return null
}

function KarhutlaDetail({ id }: { id: string }) {
  const { data } = useKarhutla()
  const payload = data?.items
  const h = payload?.hotspots.find((i) => hotspotKey(i) === id)
  if (!payload || !h) return <Gone layer="karhutla" loading={payload ? false : undefined} />
  const place = payload.places[h[5]]
  const time = h[4] * 1000
  const here: LonLat = [h[1], h[0]]
  const regency = place?.[2]
  const inRegency = regency ? payload.hotspots.filter((o) => isFire(o) && payload.places[o[5]]?.[2] === regency && payload.places[o[5]]?.[3] === place[3]) : []
  const high = inRegency.filter((o) => o[2] === 'h').length
  const volcano = h[7] ? payload.volcanoes?.[h[7]] : undefined
  const industry = industryOf(h)
  const partial = missingText('karhutla', data?.missing)
  const km = volcano ? distanceKm(here, [volcano.lon, volcano.lat]) : 0
  const title = volcano ? `Heat on ${volcano.name}` : industry ? `Heat at ${industry}` : placeLabel(place)
  const unlessTitle = (part?: string) => (part === title ? undefined : part)

  return (
    <>
      <DetailHeader
        layer="karhutla"
        traits={{ conf: confOf(h) }}
        kind={volcano ? 'Volcano heat' : industry ? 'Industrial heat' : undefined}
        title={title}
        subtitle={`${formatAgo(time)}, ${dateAt(time, zoneAt(h[1], h[0]))}`}
      />
      <StaleNote layer="karhutla" />
      {partial && isFire(h) && <Notice>{partial}.</Notice>}
      {volcano ? (
        <>
          <Notice>
            {`This is most likely lava or the crater, not a forest fire. It is ${km < 1 ? 'less than 1' : Math.round(km)} km from the summit, so it is left out of the fire counts.`}
          </Notice>
          <Nearby title="The volcano" layer="volcanoes" items={[{ id: h[7]!, label: volcano.name, sub: `Alert level ${volcano.level} of 4` }]} />
        </>
      ) : industry ? (
        <Notice>This is industrial heat, most likely from the furnaces there and not a forest fire. It is left out of the fire counts.</Notice>
      ) : (
        regency && <Lead value={formatNumber(inRegency.length)} unit={inRegency.length === 1 ? 'hotspot' : 'hotspots'} label={`in ${regency} in 24 hours, ${formatNumber(high)} of them high confidence`} />
      )}
      <Facts
        rows={[
          ['Confidence', `${confidenceNames[h[2]]}${!isFire(h) ? '' : h[2] === 'h' ? ', very likely a real fire' : h[2] === 'l' ? ', may be a hot roof or sun glare' : ''}`],
          ['Village', unlessTitle(place?.[0])],
          ['District', unlessTitle(place?.[1])],
          ['Regency', unlessTitle(place?.[2])],
          ['Province', unlessTitle(place?.[3])],
          ['Seen by', `${satelliteNames[h[3]] ?? 'Satellite'}${h[6] > 1 ? `, ${plural(h[6], 'time')}` : ''}`],
          ['Location', <span className="num">{formatCoord(h[0], h[1])}</span>],
        ]}
      />
      <Section>
        <ExternalLink href="https://sipongi.gakkum.kehutanan.go.id/peta">Open the SiPongi+ map</ExternalLink>
      </Section>
    </>
  )
}

export const karhutlaModule = { Layer: KarhutlaLayer, Detail: KarhutlaDetail }
