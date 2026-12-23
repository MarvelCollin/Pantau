import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import { formatCoord, niceName } from '../lib/format'
import { distanceKm } from '../lib/geo'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Prose, Section, StaleNote } from '../ui/Detail'
import { Nearby } from '../ui/Nearby'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface CrewPost {
  id: string
  name: string
  unit: string
  lat: number
  lon: number
}

export interface CrewReport {
  id: string
  kind: 'suppression' | 'groundcheck'
  unit: string
  date: string
  place: string
  note?: string
  burnedHa?: number
  extinguishedHa?: number
  hotspotDate?: string
  satellite?: string
  lat: number
  lon: number
}

export interface FireCrews {
  posts: CrewPost[]
  reports: CrewReport[]
}

const kindNames = { suppression: 'Firefighting', groundcheck: 'Ground check' }

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function formatDay(date: string) {
  return day.format(new Date(`${date}T00:00:00Z`))
}

function hectares(value: number) {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} ha`
}

export function useFireCrews(enabled = true) {
  return useEnvelope<FireCrews>({ key: 'firecrews', path: '/api/karhutla/crews', enabled, staleMs: 30 * 60_000, pollMs: 30 * 60_000 })
}

function FireCrewsLayer() {
  const on = useLayerOn('firecrews')
  const query = useFireCrews(on)
  const palette = usePalette()
  const payload = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      payload && {
        type: 'FeatureCollection',
        features: [
          ...payload.posts.map((p) => ({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
            properties: { id: `post:${p.id}`, kind: 'post', title: `${p.name}, fire crew post` },
          })),
          ...payload.reports.map((r) => ({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [r.lon, r.lat] },
            properties: { id: r.id, kind: r.kind, title: `${kindNames[r.kind]} by ${r.unit}, ${formatDay(r.date)}` },
          })),
        ],
      },
    [payload],
  )

  const specs = useMemo<LayerSpec[]>(
    () => [
      {
        id: 'firecrews-icon',
        type: 'symbol',
        filter: ['any', ['!=', ['get', 'kind'], 'post'], ['>=', ['zoom'], 6]],
        layout: {
          'icon-image': ['match', ['get', 'kind'], 'post', 'flag-crew', 'suppression', 'drop-crew', 'check-crew'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4, ['match', ['get', 'kind'], 'post', 0.6, 'suppression', 0.5, 0.36], 10, ['match', ['get', 'kind'], 'post', 1, 'suppression', 0.95, 0.7]],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['match', ['get', 'kind'], 'post', 2, 'suppression', 1, 0],
        },
      } as LayerSpec,
    ],
    [palette],
  )

  useMapLayer({ owner: 'firecrews', sourceId: 'firecrews', layers: specs, data, visible: on, interactive: ['firecrews-icon'] })

  useLayerStatus('firecrews', on, query, {
    count: payload?.reports.length,
    note: `reports in 30 days, ${payload?.posts.length ?? 0} posts`,
    staleAfterMs: 4 * 3600_000,
  })
  return null
}

const REACH_KM = 50

function PostDetail({ post, reports }: { post: CrewPost; reports: CrewReport[] }) {
  const nearby = reports.filter((r) => distanceKm([r.lon, r.lat], [post.lon, post.lat]) <= REACH_KM)

  return (
    <>
      <DetailHeader layer="firecrews" traits={{ kind: 'post' }} kind="Fire crew post" title={post.name} subtitle="Manggala Agni, the fire brigade of the Ministry of Forestry" />
      <StaleNote layer="firecrews" />
      {nearby.length > 0 ? <Lead value={nearby.length} unit={nearby.length === 1 ? 'report' : 'reports'} label={`within ${REACH_KM} km in the past 30 days`} /> : <Prose>No field reports within {REACH_KM} km in the past 30 days.</Prose>}
      <Nearby title="Latest work nearby" layer="firecrews" items={nearby.slice(0, 5).map((r) => ({ id: r.id, label: placeParts(r.place).slice(0, 2).join(', '), sub: `${kindNames[r.kind]}, ${formatDay(r.date)}` }))} />
      <Facts rows={[['Location', <span className="num">{formatCoord(post.lat, post.lon)}</span>]]} />
      <Section>
        <ExternalLink href="https://sipongi.gakkum.kehutanan.go.id/hard-manggala-agni">About Manggala Agni</ExternalLink>
      </Section>
    </>
  )
}

function placeParts(place: string): string[] {
  return place.split(', ').map((part) => niceName(part.replace(/^(kota\/kabupaten|kecamatan|kabupaten|kelurahan|desa)\s+/i, '')))
}

function ReportDetail({ report: r }: { report: CrewReport }) {
  const [village, ...around] = placeParts(r.place)
  return (
    <>
      <DetailHeader layer="firecrews" traits={{ kind: r.kind }} kind={kindNames[r.kind]} title={village} subtitle={[formatDay(r.date), ...around].join(', ')} />
      <StaleNote layer="firecrews" />
      {r.extinguishedHa !== undefined && <Lead value={hectares(r.extinguishedHa)} label={r.burnedHa !== undefined ? `put out, of ${hectares(r.burnedHa)} burned` : 'put out'} />}
      {r.note && <Prose lang="id">{r.note}</Prose>}
      <Facts
        rows={[
          ['Burned area', r.extinguishedHa === undefined && r.burnedHa !== undefined ? hectares(r.burnedHa) : undefined],
          ['Hotspot seen', [r.hotspotDate && formatDay(r.hotspotDate), r.satellite].filter(Boolean).join(', ')],
          ['Reported by', `Manggala Agni, ${r.unit}`],
          ['Location', <span className="num">{formatCoord(r.lat, r.lon)}</span>],
        ]}
      />
      <Section>
        <ExternalLink href="https://sipongi.gakkum.kehutanan.go.id/peta">Open the SiPongi+ map</ExternalLink>
      </Section>
    </>
  )
}

function FireCrewDetail({ id }: { id: string }) {
  const { data } = useFireCrews()
  const payload = data?.items
  if (!payload) return <Gone layer="firecrews" />
  const post = payload.posts.find((p) => `post:${p.id}` === id)
  if (post) return <PostDetail post={post} reports={payload.reports} />
  const report = payload.reports.find((r) => r.id === id)
  return report ? <ReportDetail report={report} /> : <Gone layer="firecrews" loading={false} />
}

export const fireCrewsModule = { Layer: FireCrewsLayer, Detail: FireCrewDetail }
