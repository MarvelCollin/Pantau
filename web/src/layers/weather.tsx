import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { RasterSourceSpecification } from 'maplibre-gl'
import { getJson } from '../lib/api'
import { formatAgo, formatCoord, formatNumber } from '../lib/format'
import { plainPlace } from '../lib/place'
import { useOnline } from '../lib/useOnline'
import { nearestTown } from '../map/towns'
import { bearing, compass, distanceKm } from '../lib/geo'
import { clockAt, homeZone, zoneAt, zoneName } from '../lib/time'
import { firstLabelLayer, useMap } from '../map/context'
import { useLayerOn, useStore } from '../state/store'
import { positionOf, useTimeline } from '../time/timeline'
import { ActionButton, Actions, DetailHeader, ExternalLink, Facts, Lead, Prose, Section } from '../ui/Detail'
import { airCategories, airCategoryOf, ispuLabel, useAir } from './air'
import { isDoubtful } from './doubt'
import { nearestFire, smokePassing } from './fireNear'
import { isFire } from './hotspots'
import { useKarhutla } from './karhutla'
import { isRaining, rainWord } from './rainWord'
import { pmWord, useSmoke } from './smoke'
import { frameId, useRadarFrames } from './radarFrames'
import { spotName } from './spotName'
import { useLayerStatus } from './useLayerStatus'
import styles from './weather.module.css'

interface RadarIndex {
  host: string
  radar: { past: { time: number; path: string }[] }
}

const DAY_MS = 86_400_000
const STATION_KM = 25
const HALF_HOUR_MS = 30 * 60_000
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best'
const IMERG = 'IMERG_Precipitation_Rate_30min'
const IMERG_MATRIX = 'GoogleMapsCompatible_Level6'
const SATELLITE_ID = 'rain-satellite'

function useRadarIndex(enabled: boolean) {
  return useQuery({
    queryKey: ['radar'],
    queryFn: async ({ signal }) => {
      const index = await getJson<RadarIndex>('https://api.rainviewer.com/public/weather-maps.json', signal)
      const last = index.radar.past.at(-1)
      return { fetchedAt: last ? last.time * 1000 : Date.now(), index }
    },
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: (query) => (query.state.status === 'error' ? 45_000 : 5 * 60_000),
  })
}

function utcDay(time: number) {
  return new Date(time).toISOString().slice(0, 10)
}

function imergStamp(time: number) {
  return new Date(time).toISOString().slice(0, 19) + 'Z'
}

function imergTile(stamp: string, z: string, y: string, x: string) {
  return `${GIBS}/${IMERG}/default/${stamp}/${IMERG_MATRIX}/${z}/${y}/${x}.png`
}

async function latestImerg(signal: AbortSignal): Promise<number | null> {
  const now = Date.now()
  const res = await fetch(`${GIBS}/1.0.0/${IMERG}/default/${IMERG_MATRIX}/all/${utcDay(now - 3 * DAY_MS)}--${utcDay(now + 2 * DAY_MS)}.xml`, { signal })
  if (!res.ok) throw new Error('http_' + res.status)
  const domain = /<Domain>([^<]*)<\/Domain>/.exec(await res.text())?.[1].trim()
  if (!domain) return null
  const range = domain.split(',').at(-1)!.split('/')
  const latest = Date.parse(range[1] ?? range[0])
  if (!Number.isFinite(latest)) return null
  for (let step = 0; step < 8; step++) {
    const time = latest - step * HALF_HOUR_MS
    if (time > now) continue
    if (await imergReady(time, signal)) return time
  }
  return null
}

async function imergReady(time: number, signal: AbortSignal) {
  const tile = imergTile(imergStamp(time), '3', '4', '6')
  const probes = await Promise.all(
    [0, 1, 2].map((i) =>
      fetch(`${tile}?probe=${Date.now()}-${i}`, { signal })
        .then((res) => res.ok)
        .catch(() => false),
    ),
  )
  return probes.every(Boolean)
}

function useSatelliteRain(enabled: boolean) {
  return useQuery({
    queryKey: ['radar-satellite'],
    queryFn: async ({ signal }) => ({ time: await latestImerg(signal) }),
    enabled,
    staleTime: 15 * 60_000,
    refetchInterval: 15 * 60_000,
  })
}

function WeatherLayer() {
  const on = useLayerOn('weather')
  const map = useMap()
  const query = useRadarIndex(on)
  const satellite = useSatelliteRain(on)
  const satelliteTime = satellite.data?.time ?? null
  const satelliteKey = satelliteTime ? imergStamp(satelliteTime) : undefined
  const host = query.data?.index.host
  const framesKey = query.data?.index.radar.past.map((f) => f.path).join(',') ?? ''
  const frames = useMemo(() => query.data?.index.radar.past ?? [], [framesKey])
  const track = useTimeline((s) => s.tracks.weather)
  const position = useTimeline((s) => s.positions.weather)
  const playing = useTimeline((s) => s.playing && s.active === 'weather')
  const current = Math.min(frames.length - 1, track ? Math.round(positionOf(track, position)) : frames.length - 1)
  const { broken, waiting } = useRadarFrames(map, on, host, frames, current, playing)

  useEffect(() => {
    if (!on || frames.length === 0) return
    useTimeline.getState().setTrack('weather', {
      label: 'Rain radar',
      times: frames.map((f) => f.time * 1000),
      rest: frames.length - 1,
      smooth: false,
      stepsPerSecond: 2.2,
      credit: satelliteKey ? 'RainViewer and NASA GPM' : 'RainViewer',
    })
  }, [on, frames, satelliteKey])

  useEffect(() => {
    if (!on) return
    return () => useTimeline.getState().setTrack('weather', null)
  }, [on])

  useEffect(() => {
    if (!map || !on || !satelliteKey) return
    const source: RasterSourceSpecification = { type: 'raster', tiles: [imergTile(satelliteKey, '{z}', '{y}', '{x}')], tileSize: 256, maxzoom: 6 }
    map.addSource(SATELLITE_ID, source)
    map.addLayer(
      { id: SATELLITE_ID, type: 'raster', source: SATELLITE_ID, metadata: { pantau: 'weather' }, paint: { 'raster-opacity': 0.5, 'raster-fade-duration': 0 } },
      map.getLayer(frameId(0)) ? frameId(0) : firstLabelLayer(map),
    )
    return () => {
      if (!map.style) return
      if (map.getLayer(SATELLITE_ID)) map.removeLayer(SATELLITE_ID)
      if (map.getSource(SATELLITE_ID)) map.removeSource(SATELLITE_ID)
    }
  }, [map, on, satelliteKey])

  useEffect(() => {
    const { troubles, waiting: others } = useTimeline.getState()
    useTimeline.setState({ troubles: { ...troubles, weather: broken ? 'not loaded' : undefined }, waiting: { ...others, weather: waiting } })
  }, [broken, waiting])

  const last = frames.at(-1)
  useLayerStatus('weather', on, query, {
    note: broken ? 'The radar pictures are not loading, so a clear map does not mean it is dry' : last ? `Radar at ${clockAt(last.time * 1000, homeZone)}${satelliteTime ? `, satellite estimate at ${clockAt(satelliteTime, homeZone)} where there is no radar` : ''}` : undefined,
    staleAfterMs: 30 * 60_000,
  })
  return null
}

interface Forecast {
  current: {
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    precipitation: number
    weather_code: number
    wind_speed_10m: number
    wind_direction_10m: number
  }
  hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: number[] }
}

interface AirQuality {
  current: { pm2_5: number }
}

interface Place {
  localityInfo?: { administrative?: { name: string; adminLevel?: number }[]; informative?: { name: string; description?: string }[] }
  city?: string
  locality?: string
  principalSubdivision?: string
  countryName?: string
}

const codes: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  80: 'Light showers',
  81: 'Showers',
  82: 'Violent showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm with hail',
}

const PROVINCE_LEVEL = 4

export function PointWeather({ lat, lon }: { lat: number; lon: number }) {
  const la = lat.toFixed(2)
  const lo = lon.toFixed(2)
  const zone = zoneAt(lon, lat)
  const [copied, setCopied] = useState(false)
  const fireView = useStore((s) => s.enabled.includes('karhutla') || s.enabled.includes('smoke'))
  const forecast = useQuery({
    queryKey: ['forecast', la, lo, zone],
    queryFn: ({ signal }) =>
      getJson<Forecast>(
        `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,precipitation_probability&forecast_hours=12&timezone=${encodeURIComponent(zoneName(zone))}`,
        signal,
      ),
    staleTime: 15 * 60_000,
  })
  const air = useQuery({
    queryKey: ['air-here', la, lo],
    queryFn: ({ signal }) => getJson<AirQuality>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${la}&longitude=${lo}&current=pm2_5`, signal),
    staleTime: 30 * 60_000,
  })
  const place = useQuery({
    queryKey: ['place', la, lo],
    queryFn: ({ signal }) => getJson<Place>(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${la}&longitude=${lo}&localityLanguage=en`, signal),
    staleTime: 24 * 3600_000,
    meta: { persist: true },
  })

  const station = useAir().data?.items
  const measured = useMemo(() => {
    const usable = (station ?? []).filter((s) => !isDoubtful(s, station!))
    const [best] = usable.map((s) => ({ s, km: distanceKm([s.lon, s.lat], [lon, lat]) })).sort((a, b) => a.km - b.km)
    return best && best.km <= STATION_KM ? best : undefined
  }, [station, lon, lat])

  const fires = useKarhutla(fireView).data?.items
  const smoke = useSmoke(fireView).data?.items
  const fire = useMemo(() => fires && nearestFire([lon, lat], fires.hotspots.filter(isFire).map((h) => ({ at: [h[1], h[0]], time: h[4] * 1000 }))), [fires, lon, lat])
  const passing = smoke && smokePassing([lon, lat], smoke.plumes, (Date.now() / 1000 - smoke.start) / 3600)
  const pm = air.data?.current.pm2_5
  const airWord = measured ? airCategories[measured.s.category].en : pm === undefined ? undefined : pmWord(pm)

  const airColor = airWord && airCategoryOf(airWord)?.color
  const airTone = airColor && `var(${airColor})`

  const p = place.data
  const online = useOnline()
  const water = p?.localityInfo?.informative?.find((i) => /\b(sea|ocean|gulf|bay|strait)\b/i.test(i.description ?? ''))?.name
  const atSea = !!p && !p.city && !(p.localityInfo?.administrative ?? []).some((a) => (a.adminLevel ?? 0) > PROVINCE_LEVEL)
  const town = nearestTown([lon, lat])
  const fromTown = `${formatNumber(Math.round(town.km))} km ${compass(bearing([town.lon, town.lat], [lon, lat]))} of ${town.name}`
  const name = (p && (atSea ? water || 'Open sea' : plainPlace(p.city || p.locality))) || spotName(lon, lat)
  const sub = atSea ? fromTown : p ? [plainPlace(p.locality) !== name ? plainPlace(p.locality) : undefined, plainPlace(p.principalSubdivision) !== name ? plainPlace(p.principalSubdivision) : undefined, p.countryName].filter(Boolean).join(', ') : ''
  const c = forecast.data?.current
  const raining = !!c && isRaining(c)
  const hours = useMemo(() => {
    const h = forecast.data?.hourly
    return h ? h.time.slice(0, 12).map((t, i) => ({ t, temp: h.temperature_2m[i], rain: h.precipitation_probability[i] })) : []
  }, [forecast.data])

  return (
    <>
      <DetailHeader
        layer="weather"
        kind={fireView ? 'Air and weather here' : 'Weather here'}
        title={name}
        subtitle={sub || formatCoord(lat, lon)}
        glance={fireView && airWord ? `Air ${airWord.toLowerCase()}${fire ? `, nearest hotspot ${formatNumber(Math.max(1, Math.round(fire.km)))} km` : ''}` : c && `${Math.round(c.temperature_2m)}°, ${(codes[c.weather_code] ?? 'Mixed conditions').toLowerCase()}`}
      />
      {fireView && (
        <>
          {measured ? (
            <Lead value={airWord} tone={airTone} label={`Air measured ${Math.max(1, Math.round(measured.km))} km away at ${clockAt(measured.s.time, zone)}, ISPU ${ispuLabel(measured.s.ispu)}`} />
          ) : (
            airWord && <Lead value={airWord} tone={airTone} label={`Air here now, PM2.5 ${Math.round(pm!)} µg/m³ in the forecast model`} />
          )}
          <Facts
            rows={[
              ['Nearest hotspot', fire && <span className="num">{`${formatNumber(Math.max(1, Math.round(fire.km)))} km ${fire.side}, seen ${formatAgo(fire.time)}`}</span>],
              ['Smoke', smoke && (passing ? `From ${passing.from || 'a fire area'}, may pass here around ${clockAt((smoke.start + passing.hour * 3600) * 1000, zone)}` : 'No large smoke path comes this way in the next day')],
            ]}
          />
        </>
      )}
      {!online && !c ? (
        <Prose>You are offline, and weather needs a connection. It loads by itself when you are back.</Prose>
      ) : forecast.isError ? (
        <>
          <Prose>The weather service is not answering.</Prose>
          <Actions>
            <ActionButton onClick={() => forecast.refetch()}>Try again</ActionButton>
          </Actions>
        </>
      ) : !c ? (
        <div className={styles.wait} role="status" aria-label="Loading weather">
          <span className="skeleton" style={{ width: 130, height: 38 }} />
          <span className="skeleton" style={{ width: '70%', height: 18 }} />
          <span className="skeleton" style={{ width: '100%', height: 92 }} />
        </div>
      ) : (
        <>
          <Lead value={`${Math.round(c.temperature_2m)}°`} label={`${codes[c.weather_code] ?? 'Mixed conditions'}, feels like ${Math.round(c.apparent_temperature)}°. ${rainWord(hours, raining)}`} />
          {hours.length > 0 && (
            <ol className={styles.hours} tabIndex={0} aria-label={`Next 12 hours, ${zone}`}>
              {hours.map((h, i) => {
                const wet = i === 0 && raining
                return (
                  <li key={h.t} className={styles.hour}>
                    <span className={`num ${styles.when}`}>{i === 0 ? 'Now' : h.t.slice(11, 16)}</span>
                    <span className={`num ${styles.temp}`}>{Math.round(i === 0 ? c.temperature_2m : h.temp)}°</span>
                    <span className={styles.bar} aria-hidden="true">
                      <span style={{ height: wet ? '100%' : `${h.rain}%` }} />
                    </span>
                    <span className={`num ${styles.when}`}>
                      {wet ? (
                        'Raining'
                      ) : (
                        <>
                          {h.rain}%<span className="sr-only"> chance of rain</span>
                        </>
                      )}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
          <Facts
            rows={[
              ['Rain now', <span className="num">{c.precipitation > 0 ? `${c.precipitation} mm` : 'None'}</span>],
              ['Wind', <span className="num">{`${Math.round(c.wind_speed_10m)} km/h from the ${compass(c.wind_direction_10m)}`}</span>],
              ['Humidity', <span className="num">{c.relative_humidity_2m}%</span>],
              ['Air, measured', measured && !fireView ? <span className="num">{`${airCategories[measured.s.category].en}, ISPU ${ispuLabel(measured.s.ispu)}, ${Math.max(1, Math.round(measured.km))} km away at ${clockAt(measured.s.time, zone)}`}</span> : undefined],
              [measured ? 'Air, forecast' : 'Air', air.data ? <span className="num">{`${pmWord(air.data.current.pm2_5)}, PM2.5 ${Math.round(air.data.current.pm2_5)} µg/m³${measured ? '' : ' (model)'}`}</span> : undefined],
              [
                'Location',
                <button
                  type="button"
                  className={styles.copy}
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(`${lat.toFixed(5)}, ${lon.toFixed(5)}`)
                      .then(() => setCopied(true))
                      .catch(() => setCopied(false))
                  }
                >
                  <span className="num">{formatCoord(lat, lon)}</span>
                  <span role="status">{copied ? ', copied' : ''}</span>
                </button>,
              ],
            ]}
          />
        </>
      )}
      <Section>
        <ExternalLink href="https://www.bmkg.go.id/cuaca/prakiraan-cuaca">Official forecast on BMKG</ExternalLink>
      </Section>
    </>
  )
}

export const weatherModule = { Layer: WeatherLayer, Detail: () => null }
