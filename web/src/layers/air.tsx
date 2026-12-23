import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import type { ExpressionSpecification } from 'maplibre-gl'
import { formatAgo, formatCoord, formatNumber, niceName } from '../lib/format'
import { distanceKm, type LonLat } from '../lib/geo'
import { clockAt, zoneAt } from '../lib/time'
import { labelOffset, labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn, useSelectedId } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Notice, Section, StaleNote } from '../ui/Detail'
import { Nearby } from '../ui/Nearby'
import { ISPU_TOP, isDoubtful } from './doubt'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export type AirCategory = 'good' | 'moderate' | 'unhealthy' | 'very_unhealthy' | 'hazardous'

export interface AirStation {
  id: string
  city: string
  province: string
  address: string
  time: number
  ispu: number
  category: AirCategory
  lat: number
  lon: number
}

export const airCategories: Record<AirCategory, { en: string; color: string; advice: string }> = {
  good: { en: 'Good', color: '--lvl-1', advice: 'The air is clean. Being outside is fine for everyone.' },
  moderate: { en: 'Moderate', color: '--air-moderate', advice: 'Fine for most people. If smoke bothers you, keep hard exercise outside short.' },
  unhealthy: { en: 'Unhealthy', color: '--lvl-3', advice: 'Cut long or hard activity outside. Children, older people and people with asthma or heart disease should stay in more.' },
  very_unhealthy: { en: 'Very unhealthy', color: '--lvl-4', advice: 'Avoid being outside. Wear an N95 or KF94 mask if you must go out, and keep windows closed.' },
  hazardous: { en: 'Hazardous', color: '--air-hazardous', advice: 'Stay indoors with the windows shut and follow the local health office.' },
}

export const ALL_AIR_ZOOM = 6

export function airCategoryOf(name: string) {
  return Object.values(airCategories).find((c) => c.en === name)
}

export function ispuLabel(ispu: number) {
  return ispu > ISPU_TOP ? `${ISPU_TOP}+` : String(ispu)
}

function byWorry(fine: number, bad: number): ExpressionSpecification {
  return ['case', ['>', ['get', 'ispu'], 100], bad, fine]
}

export function useAir(enabled = true) {
  return useEnvelope<AirStation[]>({ key: 'air', path: '/api/air', enabled, staleMs: 15 * 60_000, pollMs: 15 * 60_000 })
}

function AirLayer() {
  const on = useLayerOn('air')
  const query = useAir(on)
  const palette = usePalette()
  const selected = useSelectedId('air')
  const items = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      items && {
        type: 'FeatureCollection',
        features: items.map((s) => {
          const doubtful = isDoubtful(s, items)
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
            properties: { id: s.id, cat: doubtful ? 'none' : s.category, ispu: doubtful ? 0 : s.ispu, weight: s.ispu, label: doubtful ? '?' : ispuLabel(s.ispu), title: `${niceName(s.city)}, ${doubtful ? 'air sensor probably wrong' : `air ${airCategories[s.category].en.toLowerCase()}, ISPU ${ispuLabel(s.ispu)}`}` },
            }
        }),
      },
    [items],
  )

  const specs = useMemo<LayerSpec[]>(() => {
    const worthShowing: ExpressionSpecification = ['any', ['>', ['get', 'ispu'], 100], ['>=', ['zoom'], ALL_AIR_ZOOM]]
    return [
      {
        id: 'air-dot',
        type: 'symbol',
        filter: worthShowing,
        layout: {
          'icon-image': ['concat', 'tile-', ['get', 'cat']],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, byWorry(0.42, 0.55), 6, byWorry(0.42, 0.75), 9, byWorry(0.8, 1)],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'ispu'],
        },
        paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 5, byWorry(0.8, 1), 7, 1] },
      } as LayerSpec,
      {
        id: 'air-value',
        type: 'symbol',
        filter: ['any', ['>', ['get', 'ispu'], 100], ['>=', ['zoom'], 6.5]],
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 7, 13], 'text-offset': labelOffset(selected, 0.75), 'text-anchor': 'top', 'symbol-sort-key': ['-', ['get', 'ispu']] },
        paint: labelPaint(palette),
      } as LayerSpec,
    ]
  }, [palette, selected])

  useMapLayer({ owner: 'air', sourceId: 'air', layers: specs, data, visible: on, interactive: ['air-dot'] })
  const bad = items?.filter((s) => s.ispu > 100 && !isDoubtful(s, items)).length
  useLayerStatus('air', on, query, { count: items?.length, note: bad ? `stations, ${bad} unhealthy` : 'stations, none unhealthy', staleAfterMs: 3 * 3600_000 })
  return null
}

function AirDetail({ id }: { id: string }) {
  const { data } = useAir()
  const s = data?.items.find((i) => i.id === id)
  if (!s) return <Gone layer="air" loading={data ? false : undefined} />
  const category = airCategories[s.category]
  const here: LonLat = [s.lon, s.lat]
  const doubtful = isDoubtful(s, data!.items)
  const cat = doubtful ? 'none' : s.category
  const near = data!.items
    .filter((o) => o.id !== s.id)
    .map((o) => ({ o, km: distanceKm([o.lon, o.lat], here) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3)

  return (
    <>
      <DetailHeader layer="air" traits={{ cat }} title={niceName(s.city)} subtitle={`Measured at ${clockAt(s.time, zoneAt(s.lon, s.lat))}, ${formatAgo(s.time)}`} />
      <StaleNote layer="air" />
      {doubtful ? (
        <Lead value="Probably wrong" label={`The sensor sent ISPU ${formatNumber(s.ispu)}, far above the top of the scale, and no station near it agrees. See the stations below.`} />
      ) : (
        <Lead value={category.en} tone={`var(${category.color})`} label={`ISPU ${ispuLabel(s.ispu)}. ${category.advice}`} />
      )}
      {s.ispu > ISPU_TOP && !doubtful && <Notice>The station sent {formatNumber(s.ispu)}, above the top of the scale. The sensor may be wrong.</Notice>}
      <Facts
        rows={[
          ['Station', s.address],
          ['Province', niceName(s.province)],
          ['The scale', 'ISPU is the official Indonesian index. Up to 50 is good, over 100 is unhealthy, over 300 is hazardous.'],
          ['Location', <span className="num">{formatCoord(s.lat, s.lon)}</span>],
        ]}
      />
      <Nearby title="Nearest other stations" layer="air" items={near.map(({ o, km }) => ({ id: o.id, label: niceName(o.city), sub: `${isDoubtful(o, data!.items) ? 'Sensor probably wrong' : `${airCategories[o.category].en}, ISPU ${ispuLabel(o.ispu)}`}, ${Math.round(km)} km away` }))} />
      <Section>
        <ExternalLink href="https://sipongi.gakkum.kehutanan.go.id/peta">Open the SiPongi+ map</ExternalLink>
      </Section>
    </>
  )
}

export const airModule = { Layer: AirLayer, Detail: AirDetail }
