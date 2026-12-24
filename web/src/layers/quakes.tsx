import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import { useEnvelope } from './useStaticLayer'
import { formatAgo, formatCoord } from '../lib/format'
import { distanceKm, type LonLat } from '../lib/geo'
import { feltGroups, plainPlace } from '../lib/place'
import { dateAt, zoneAt } from '../lib/time'
import { dotLayers, labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useRipples } from '../map/useRipples'
import { useLayerOn, useSelectedId } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Notice, Section, StaleNote } from '../ui/Detail'
import { Nearby } from '../ui/Nearby'
import { isTsunamiRisk } from './facts'
import { useLayerStatus } from './useLayerStatus'
import styles from './quakes.module.css'

export interface Quake {
  id: string
  source: 'BMKG' | 'USGS'
  time: number
  lat: number
  lon: number
  mag: number
  depthKm: number
  place: string
  felt?: string
  tsunami?: string
  shakemap?: string
  url?: string
}

const DAY_MS = 24 * 3600_000

export function quakeTraits(q: Pick<Quake, 'time'>, now = Date.now()) {
  return { recent: now - q.time < DAY_MS ? 1 : 0 }
}

export function useQuakes(enabled = true) {
  return useEnvelope<Quake[]>({ key: 'quakes', path: '/api/quakes', enabled, staleMs: 60_000, pollMs: 60_000 })
}

function byMagnitude(scale: number) {
  return ['interpolate', ['linear'], ['get', 'mag'], 2.5, 3.5 * scale, 4, 6 * scale, 5, 9.5 * scale, 6, 14 * scale, 7, 20 * scale]
}

function depthWord(km: number): string {
  if (km < 30) return 'very shallow, so shaking is felt more'
  if (km < 70) return 'shallow'
  if (km < 300) return 'medium depth'
  return 'very deep, so shaking is weak at the surface'
}

const LISTED = 6

function listed(places: string[]): string {
  if (places.length <= LISTED) return places.join(', ')
  return `${places.slice(0, LISTED).join(', ')} and ${places.length - LISTED} more`
}

function QuakesLayer() {
  const on = useLayerOn('quakes')
  const query = useQuakes(on)
  const palette = usePalette()
  const selected = useSelectedId('quakes')
  const items = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(() => {
    if (!items) return undefined
    const now = Date.now()
    return {
      type: 'FeatureCollection',
      features: [...items]
        .sort((a, b) => a.time - b.time)
        .map((q) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [q.lon, q.lat] },
          properties: { id: q.id, mag: q.mag, ...quakeTraits(q, now), weight: q.mag, ring: q.mag >= 6 ? 1 + (q.mag - 5.5) * 0.25 : 1, title: `M ${q.mag.toFixed(1)}, ${plainPlace(q.place)}` },
        })),
    }
  }, [items])

  const specs = useMemo<LayerSpec[]>(
    () => [
      ...dotLayers(
        {
          id: 'quakes-circle',
          radius: ['interpolate', ['linear'], ['zoom'], 2.5, byMagnitude(0.55), 4, byMagnitude(0.75), 6, byMagnitude(1)],
          color: palette.v('--c-quakes'),
          opacity: ['case', ['==', ['get', 'recent'], 1], 1, 0.32],
          sortKey: ['+', ['*', ['get', 'recent'], 10], ['-', 0, ['get', 'mag']]],
        },
        palette,
      ),
      {
        id: 'quakes-label',
        type: 'symbol',
        filter: ['>=', ['get', 'mag'], ['step', ['zoom'], ['case', ['==', ['get', 'recent'], 1], 5, 6], 5.2, 5]],
        layout: {
          'text-field': ['number-format', ['get', 'mag'], { locale: 'en', 'min-fraction-digits': 1, 'max-fraction-digits': 1 }],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
          'text-offset': ['case', ['==', ['to-string', ['get', 'id']], selected ?? ''], ['case', ['>=', ['get', 'mag'], 6.5], ['literal', [0, 2.7]], ['literal', [0, 2]]], ['>=', ['get', 'mag'], 6.5], ['literal', [0, 1.5]], ['literal', [0, 0.9]]],
          'text-anchor': 'top',
          'symbol-sort-key': ['-', ['*', ['get', 'recent'], -10], ['get', 'mag']],
        },
        paint: labelPaint(palette),
      } as LayerSpec,
    ],
    [palette, selected],
  )

  useMapLayer({ owner: 'quakes', sourceId: 'quakes', layers: specs, data, visible: on, interactive: ['quakes-circle'], belowLabels: 'dots' })

  const fresh = useMemo<LonLat[]>(() => {
    if (!on || !items) return []
    return items.filter((q) => Date.now() - q.time < 3 * 3600_000 && q.mag >= 3).map((q) => [q.lon, q.lat])
  }, [on, items])
  useRipples(fresh)

  const today = items?.filter((q) => Date.now() - q.time < DAY_MS).length
  useLayerStatus('quakes', on, query, { count: today, note: `in 24 hours, ${items?.length ?? 0} recent`, staleAfterMs: 10 * 60_000 })
  return null
}

function QuakeDetail({ id }: { id: string }) {
  const { data } = useQuakes()
  const q = data?.items.find((i) => i.id === id)
  if (!q) return <Gone layer="quakes" loading={data ? false : undefined} />
  const here: LonLat = [q.lon, q.lat]
  const felt = feltGroups(q.felt)
  const near = (data?.items ?? [])
    .map((o) => ({ o, km: distanceKm([o.lon, o.lat], here) }))
    .filter(({ o, km }) => o.id !== q.id && km <= 150)
    .slice(0, 5)

  return (
    <>
      <DetailHeader layer="quakes" traits={quakeTraits(q)} title={plainPlace(q.place)} subtitle={`${formatAgo(q.time)}, ${dateAt(q.time, zoneAt(q.lon, q.lat))}`} />
      <StaleNote layer="quakes" />
      <Lead value={`M ${q.mag.toFixed(1)}`} label={`${Math.round(q.depthKm)} km deep, ${depthWord(q.depthKm)}`} />
      {q.tsunami && (isTsunamiRisk(q) ? <Notice tone="danger">{q.tsunami}</Notice> : <p>{q.tsunami}</p>)}
      {felt.length > 0 && (
        <Section title="Who felt it">
          <ul className={styles.felt}>
            {felt.map((g) => (
              <li key={g.scale}>
                <strong>{listed(g.places)}</strong>
                <span>{`${g.words} (${g.scale})`}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Facts
        rows={[
          ['Felt in', felt.length > 0 ? undefined : q.felt],
          ['Location', <span className="num">{formatCoord(q.lat, q.lon)}</span>],
          ['Reported by', q.source],
        ]}
      />
      <Nearby
        title="Also within 150 km"
        layer="quakes"
        items={near.map(({ o, km }) => ({ id: o.id, label: `M ${o.mag.toFixed(1)}, ${plainPlace(o.place)}`, sub: `${formatAgo(o.time)}, ${Math.round(km)} km from this one` }))}
      />
      <Section>
        {q.shakemap && <ExternalLink href={q.shakemap}>Shake map on BMKG</ExternalLink>}
        {q.url ? (
          <ExternalLink href={q.url}>Event page on USGS</ExternalLink>
        ) : (
          <ExternalLink href="https://www.bmkg.go.id/gempabumi/gempabumi-terkini.bmkg">Latest earthquakes on BMKG</ExternalLink>
        )}
      </Section>
    </>
  )
}

export const quakesModule = { Layer: QuakesLayer, Detail: QuakeDetail }
