import { useMemo } from 'react'
import { plainPlace } from '../lib/place'
import { useVolcanoes } from './volcanoes'
import { useQuery } from '@tanstack/react-query'
import type { FeatureCollection } from 'geojson'
import { getJson } from '../lib/api'
import { formatAgo, formatCoord, formatNumber, plural } from '../lib/format'
import { distanceKm, type LonLat } from '../lib/geo'
import { dateAt, zoneAt } from '../lib/time'
import { dotLayers } from '../map/marks'
import { nearestTown } from '../map/towns'
import { useMapLayer } from '../map/useMapLayer'
import { usePalette } from '../map/usePalette'
import { useLayerOn } from '../state/store'
import { DetailHeader, ExternalLink, Facts, Gone, Lead, Section, StaleNote } from '../ui/Detail'
import { useLayerStatus } from './useLayerStatus'
import { useEnvelope } from './useStaticLayer'

export type Fire = [lat: number, lon: number, frp: number, confidence: 'l' | 'n' | 'h', time: number, night: 0 | 1, satellite: string, industry?: string]

const confidence = { l: 'Low', n: 'Normal', h: 'High' }

function fireId(f: Fire) {
  return `${f[0]},${f[1]},${f[4]}`
}

export function useFires(enabled = true) {
  return useEnvelope<Fire[]>({ key: 'fires', path: '/api/fires', enabled, staleMs: 20 * 60_000, pollMs: 30 * 60_000 })
}

function FiresLayer() {
  const on = useLayerOn('fires')
  const query = useFires(on)
  const palette = usePalette()
  const items = query.data?.items

  const data = useMemo<FeatureCollection | undefined>(
    () =>
      items && {
        type: 'FeatureCollection',
        features: items.map((f) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [f[1], f[0]] },
          properties: { id: fireId(f), frp: f[2], title: `${f[7] ? `Industrial heat, ${f[7]}` : 'Heat spot'}, ${f[2]} MW, ${confidence[f[3]].toLowerCase()} confidence` },
        })),
      },
    [items],
  )

  const specs = useMemo(() => {
    const size = (small: number, big: number) => ['interpolate', ['linear'], ['get', 'frp'], 0, small, 100, big]
    return dotLayers({ id: 'fires-dot', radius: ['interpolate', ['linear'], ['zoom'], 3, size(2, 4), 9, size(5, 11)], color: palette.v('--c-fires') }, palette)
  }, [palette])

  useMapLayer({ owner: 'fires', sourceId: 'fires', layers: specs, data, visible: on, interactive: ['fires-dot'] })
  useLayerStatus('fires', on, query, { count: items?.length, note: 'heat spots in 24 hours', staleAfterMs: 4 * 3600_000 })
  return null
}

interface FirePlace {
  city?: string
  locality?: string
  principalSubdivision?: string
  countryName?: string
}

const CRATER_KM = 4

function FireDetail({ id }: { id: string }) {
  const volcanoes = useVolcanoes()
  const { data } = useFires()
  const f = data?.items.find((i) => fireId(i) === id)
  const place = useQuery({
    queryKey: ['place', f?.[0], f?.[1]],
    queryFn: ({ signal }) => getJson<FirePlace>(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${f![0]}&longitude=${f![1]}&localityLanguage=en`, signal),
    enabled: !!f,
    staleTime: 24 * 3600_000,
  })
  if (!f) return <Gone layer="fires" loading={data ? false : undefined} />
  const time = f[4] * 1000
  const here: LonLat = [f[1], f[0]]
  const cluster = data!.items.filter((o) => Math.abs(o[0] - f[0]) < 0.1 && Math.abs(o[1] - f[1]) < 0.1 && distanceKm([o[1], o[0]], here) <= 10)
  const town = nearestTown(here)
  const p = place.data
  const volcano = volcanoes.data?.items.map((v) => ({ v, km: distanceKm([v.lon, v.lat], here) })).filter(({ km }) => km <= CRATER_KM).sort((a, b) => a.km - b.km)[0]?.v
  const plant = volcano ? undefined : f[7]
  const spot = p ? plainPlace(p.locality || p.city || p.principalSubdivision) : undefined
  const area = p ? [plainPlace(p.principalSubdivision), p.countryName].filter(Boolean).join(', ') : `${Math.round(town.km)} km from ${town.name}`

  return (
    <>
      <DetailHeader layer="fires" kind={volcano ? 'Volcano heat' : plant ? 'Industrial heat' : undefined} title={volcano ? `Heat on ${volcano.name}` : plant ? `Heat at ${plant}` : spot ? `Heat spot near ${spot}` : 'Heat spot'} subtitle={`${formatAgo(time)}, ${dateAt(time, zoneAt(f[1], f[0]))}`} />
      <StaleNote layer="fires" />
      <Lead value={formatNumber(f[2])} unit="MW" label={volcano ? 'Heat given off, most likely by lava or the crater and not by a forest fire' : plant ? 'Heat given off, most likely by furnaces and not by a forest fire' : 'Heat given off, a rough measure of how strong the fire is'} />
      <Facts
        rows={[
          ['Area', area],
          ['Nearest town', `${town.name}, ${Math.round(town.km)} km away`],
          ['Around it', cluster.length > 1 ? `${plural(cluster.length, 'heat spot')} within 10 km in 24 hours` : 'No other heat spot within 10 km'],
          ['Confidence', confidence[f[3]]],
          ['Seen by', `NASA satellite, ${f[5] ? 'night' : 'day'} pass`],
          ['Location', <span className="num">{formatCoord(f[0], f[1])}</span>],
        ]}
      />
      <Section>
        <ExternalLink href={`https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@${f[1]},${f[0]},12z`}>Open in NASA FIRMS</ExternalLink>
      </Section>
    </>
  )
}

export const firesModule = { Layer: FiresLayer, Detail: FireDetail }
