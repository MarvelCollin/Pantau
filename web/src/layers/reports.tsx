import { useMemo } from 'react'
import { reportPlace } from './facts'
import type { FeatureCollection } from 'geojson'
import { formatAgo, formatCoord } from '../lib/format'
import { dateAt, zoneAt } from '../lib/time'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Photo, Prose, Section, StaleNote } from '../ui/Detail'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface Report {
  id: string
  type: string
  lat: number
  lon: number
  time: number
  text?: string
  image?: string
  city?: string
  floodDepthCm?: number
  link: string
}

export const reportNames: Record<string, string> = {
  flood: 'Flood',
  fire: 'Fire',
  haze: 'Haze',
  volcano: 'Volcanic activity',
  earthquake: 'Earthquake report',
  wind: 'Strong wind',
}

const reportShapes: Record<string, string> = { flood: 'drop', haze: 'cloud', fire: 'flame', volcano: 'volcano', earthquake: 'quake', wind: 'wind' }

export function useReports(enabled = true) {
  return useEnvelope<Report[]>({ key: 'reports', path: '/api/reports', enabled, staleMs: 5 * 60_000, pollMs: 5 * 60_000 })
}

function depthWord(cm: number): string {
  if (cm <= 30) return 'Up to the ankle or shin'
  if (cm <= 70) return 'Up to the knee'
  if (cm <= 150) return 'Up to the waist or chest'
  return 'Deeper than an adult can stand in'
}

function ReportsLayer() {
  const on = useLayerOn('reports')
  const query = useReports(on)
  const palette = usePalette()
  const items = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      items && {
        type: 'FeatureCollection',
        features: items.map((r) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
          properties: { id: r.id, icon: `${reportShapes[r.type] ?? 'drop'}-report`, at: r.time, title: `${reportNames[r.type] ?? r.type} ${reportPlace(r)}` },
        })),
      },
    [items],
  )

  const specs = useMemo<LayerSpec[]>(
    () => [
      {
        id: 'reports-icon',
        type: 'symbol',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.55, 8, 0.85, 12, 1.05],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'at'],
        },
      } as LayerSpec,
    ],
    [palette],
  )

  useMapLayer({ owner: 'reports', sourceId: 'reports', layers: specs, data, visible: on, interactive: ['reports-icon'] })
  useLayerStatus('reports', on, query, { count: items?.length, note: 'in 3 days', staleAfterMs: 20 * 60_000 })
  return null
}

function ReportDetail({ id }: { id: string }) {
  const { data } = useReports()
  const r = data?.items.find((i) => i.id === id)
  if (!r) return <Gone layer="reports" loading={data ? false : undefined} />
  const name = reportNames[r.type] ?? r.type

  return (
    <>
      <DetailHeader layer="reports" title={`${name} ${reportPlace(r)}`} subtitle={`${formatAgo(r.time)}, ${dateAt(r.time, zoneAt(r.lon, r.lat))}`} />
      <StaleNote layer="reports" />
      {r.floodDepthCm !== undefined && r.floodDepthCm > 0 && <Lead value={r.floodDepthCm} unit="cm deep" label={depthWord(r.floodDepthCm)} />}
      {r.text && <Prose lang="id">{r.text}</Prose>}
      {r.image && <Photo src={r.image} width={640} height={480} alt={`Photo sent with this ${name.toLowerCase().replace(/ report$/, '')} report`} />}
      <Facts
        rows={[
          ['Sent through', 'PetaBencana, by a member of the public'],
          ['Location', <span className="num">{formatCoord(r.lat, r.lon)}</span>],
        ]}
      />
      <Section>
        <ExternalLink href={r.link}>Report on PetaBencana</ExternalLink>
      </Section>
    </>
  )
}

export const reportsModule = { Layer: ReportsLayer, Detail: ReportDetail }
