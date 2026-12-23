import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { FeatureCollection } from 'geojson'
import { Cube } from '@phosphor-icons/react'
import { getEnvelope } from '../lib/api'
import { formatCoord, formatNumber } from '../lib/format'
import { distancesIn } from '../lib/place'
import { camera } from '../map/camera'
import { labelOffset, labelPaint } from '../map/marks'
import { useMapLayer, type LayerSpec } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn, useSelectedId, useStore } from '../state/store'
import { ActionButton, Actions, DetailHeader, ExternalLink, Facts, Gone, Lead, More, Notice, Photo, Prose, Section, StaleNote } from '../ui/Detail'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export interface Volcano {
  code: string
  name: string
  regency: string
  province: string
  elevationM: number
  lat: number
  lon: number
  level: 1 | 2 | 3 | 4
  vona: boolean
  erupting: boolean
  notice?: string
}

export const levels: Record<Volcano['level'], { id: string; roman: string; means: string }> = {
  1: { id: 'Normal', roman: 'I', means: 'No unusual activity.' },
  2: { id: 'Waspada', roman: 'II', means: 'Activity is above normal. Stay out of the closed area around the crater.' },
  3: { id: 'Siaga', roman: 'III', means: 'Activity is rising and an eruption is possible. Keep well away from the closed area.' },
  4: { id: 'Awas', roman: 'IV', means: 'An eruption is under way or close. Follow evacuation orders.' },
}

export function useVolcanoes(enabled = true) {
  return useEnvelope<Volcano[]>({ key: 'volcanoes', path: '/api/volcanoes', enabled, staleMs: 15 * 60_000, pollMs: 15 * 60_000 })
}

const HORIZON_ZOOM = 8
const HORIZON_M = 100_000

function VolcanoesLayer() {
  const on = useLayerOn('volcanoes')
  const query = useVolcanoes(on)
  const palette = usePalette()
  const selected = useSelectedId('volcanoes')
  const orbiting = useStore((s) => s.orbiting !== null)
  const items = query.data?.items
  const around = useStore((s) => (s.tilted && s.view && s.view.zoom > HORIZON_ZOOM ? s.view.center.map((v) => v.toFixed(1)).join(',') : ''))

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      items && {
        type: 'FeatureCollection',
        features: items.map((v) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
          properties: { id: v.code, level: v.level, weight: v.level, name: v.name, title: `${v.name}, ${levels[v.level].id}, level ${v.level} of 4` },
        })),
      },
    [items],
  )

  const specs = useMemo<LayerSpec[]>(() => {
    const near = around ? [['<', ['distance', { type: 'Point', coordinates: around.split(',').map(Number) }], HORIZON_M]] : []
    const byLevel = (four: number, three: number, two: number, one: number) => ['match', ['get', 'level'], 4, four, 3, three, 2, two, one]
    return [
      {
        id: 'volcanoes-icon',
        type: 'symbol',
        filter: ['all', ['>=', ['get', 'level'], ['step', ['zoom'], 2, 4, 1]], ...near],
        layout: {
          'icon-image': ['concat', 'volcano-l', ['get', 'level']],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 2, byLevel(0.62, 0.55, 0.34, 0.26), 5, byLevel(0.95, 0.85, 0.6, 0.46), 9, byLevel(1.25, 1.15, 0.95, 0.85)],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'level'],
          'text-field': ['step', ['zoom'], ['case', ['>=', ['get', 'level'], 3], ['get', 'name'], ''], 7, ['case', ['>=', ['get', 'level'], 2], ['get', 'name'], ''], 9, ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12.5,
          'text-offset': labelOffset(selected, 1.1),
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: labelPaint(palette),
      },
      {
        id: 'volcanoes-space',
        type: 'symbol',
        filter: ['>=', ['get', 'level'], 2],
        layout: { 'icon-image': ['concat', 'volcano-l', ['get', 'level']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 2, 0.55, 9, 1.2], 'icon-allow-overlap': true },
        paint: { 'icon-opacity': 0 },
      },
    ] as unknown as LayerSpec[]
  }, [palette, selected, around])

  useMapLayer({ owner: 'volcanoes', sourceId: 'volcanoes', layers: specs, data, visible: on && !orbiting, interactive: ['volcanoes-icon'] })

  const alerts = items?.filter((v) => v.level >= 2).length
  useLayerStatus('volcanoes', on, query, { count: alerts, note: `of ${items?.length ?? 0} above normal`, staleAfterMs: 2 * 3600_000 })
  return null
}

interface VolcanoReport {
  period: string
  visual?: string
  photo?: string
  weather?: string
  seismic: string[]
  seismicChart?: string
  advice?: string
}

const reportDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function reportDay(period: string): string {
  const day = /\d{4}-\d{2}-\d{2}/.exec(period)?.[0]
  const time = day ? Date.parse(`${day}T00:00:00Z`) : NaN
  return Number.isNaN(time) ? period : `Report for ${reportDate.format(time)}`
}

function joined(parts: string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

function Report({ code, name }: { code: string; name: string }) {
  const { data, isPending } = useQuery({
    queryKey: ['volcano-report', code],
    queryFn: ({ signal }) => getEnvelope<VolcanoReport>(`/api/volcanoes/report?code=${code}`, signal),
    staleTime: 30 * 60_000,
    meta: { persist: true },
  })
  if (isPending)
    return (
      <Section title="Latest observation">
        <span className="skeleton" style={{ width: '100%', height: 20 }} />
        <span className="skeleton" style={{ width: '70%', height: 20 }} />
      </Section>
    )
  if (!data) return null
  const r = data.items
  const far = distancesIn(r.advice)
  return (
    <>
      {r.advice && (
        <Section title="Official advice">
          {far.length > 0 && (
            <p>
              Stay away from the summit. The {far.length === 1 ? 'distance named is' : 'distances named are'} <strong className="num">{joined(far.map((km) => `${km} km`))}</strong>, {far.length === 1 ? 'as' : 'in the directions'} told below.
            </p>
          )}
          <Prose lang="id">
            <span style={{ whiteSpace: 'pre-line' }}>{r.advice.replace(/^\s*rekomendasi\s*:?\s*/i, '')}</span>
          </Prose>
        </Section>
      )}
      <Section title="Latest observation">
        <p>{reportDay(r.period)}, written in Indonesian by MAGMA</p>
        {r.photo && <Photo src={r.photo} width={640} height={480} alt={`Observation photo of ${name}`} credit="MAGMA" from="MAGMA" />}
        {r.visual && <Prose lang="id">{r.visual}</Prose>}
      </Section>
      {(r.seismic.length > 0 || r.weather) && (
        <More label="Quakes and weather at the post">
          {r.seismic.map((s) => (
            <Prose key={s} lang="id">
              {s}
            </Prose>
          ))}
          {r.weather && <Prose lang="id">{r.weather}</Prose>}
          {r.seismicChart && <Photo src={r.seismicChart} width={640} height={400} alt={`Daily earthquake count at ${name}`} />}
        </More>
      )}
    </>
  )
}

function VolcanoDetail({ id }: { id: string }) {
  const { data } = useVolcanoes()
  const v = data?.items.find((i) => i.code === id)
  if (!v) return <Gone layer="volcanoes" loading={data ? false : undefined} />
  const level = levels[v.level]

  return (
    <>
      <DetailHeader layer="volcanoes" traits={{ level: v.level }} kind={`Volcano, ${level.id}`} title={v.name} subtitle={`${v.regency}, ${v.province}`} glance={`Level ${v.level} of 4${v.erupting ? ', erupting now' : ''}, ${formatNumber(v.elevationM)} m`} />
      <StaleNote layer="volcanoes" />
      <Lead value={level.id} tone={`var(--lvl-${v.level})`} label={`Level ${v.level} of 4. ${v.erupting ? 'Keep well away from the closed area.' : level.means}`} />
      {v.erupting && <Notice tone="danger">MAGMA marks this volcano as erupting.</Notice>}
      <Actions>
        <ActionButton
          primary
          onClick={() => {
            if (useStore.getState().orbiting) return
            useStore.setState({ tilted: true, detent: 'peek', orbiting: v.name, mountainReady: false })
            camera.orbit([v.lon, v.lat], 12.6, { onTilt: () => useStore.setState({ mountainReady: true }), onEnd: () => useStore.setState({ orbiting: null }) })
          }}
        >
          <Cube size={18} weight="bold" aria-hidden="true" />
          See the mountain in 3D
        </ActionButton>
      </Actions>
      <Facts
        rows={[
          ['Height', <span className="num">{formatNumber(v.elevationM)} m</span>],
          ['For aircraft', v.vona ? 'Ash notice issued to airlines' : undefined],
          ['Location', <span className="num">{formatCoord(v.lat, v.lon)}</span>],
        ]}
      />
      <Report code={v.code} name={v.name} />
      <Section>
        <ExternalLink href={`https://magma.esdm.go.id/v1/gunung-api/cctv/${v.code}`}>Crater cameras on MAGMA</ExternalLink>
        <ExternalLink href="https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas">All alert levels on MAGMA</ExternalLink>
      </Section>
    </>
  )
}

export const volcanoesModule = { Layer: VolcanoesLayer, Detail: VolcanoDetail }
