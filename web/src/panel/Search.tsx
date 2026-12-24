import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapPin } from '@phosphor-icons/react'
import { aircraft, servesAirport } from '../layers/aircraft'
import { useAircraftVersion } from '../layers/flights'
import { prefetchLayer } from '../layers/prefetch'
import { getEnvelope, getJson } from '../lib/api'
import { queryClient } from '../lib/query'
import { INDONESIA, camera, type LonLat } from '../map/camera'
import { isFocusLost } from '../lib/focus'
import { useStore } from '../state/store'
import { LayerMark, Mark } from '../ui/Mark'
import { LONGEST_SEARCH, flightFeed, geoResults, localResults, missingFlight, viewLayers, type GeoHit, type Result } from './results'
import { spokenFlight } from './understand'
import styles from './Search.module.css'

const EXAMPLES = ['Jakarta', 'Merapi', 'Garuda', 'Banjir', 'Gempa', 'Malioboro']
const GEO_BELOW = 6
const TYPING_MS = 280
const FLIGHT_NUMBER = /^(?:[a-z]{2,3}|[a-z]\d|\d[a-z])\s?\d{1,4}[a-z]?$/i

function flightAsked(text: string): string | undefined {
  return FLIGHT_NUMBER.test(text) ? text.toUpperCase() : spokenFlight(text)[0]
}

export function warmSearch() {
  for (const id of ['volcanoes', 'cameras', 'quakes', 'reports'] as const) prefetchLayer(id)
  queryClient.prefetchQuery({
    queryKey: ['flights', 'overview'],
    queryFn: ({ signal }) => getEnvelope('/api/flights/overview', signal),
    staleTime: 40_000,
  })
}

function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

function useCacheTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type === 'updated' && event.action.type === 'success') setTick((t) => t + 1)
      }),
    [],
  )
  return tick
}

function useResults(text: string) {
  const planes = useAircraftVersion()
  const tick = useCacheTick()
  const local = useMemo(() => localResults(text), [text, planes, tick])
  const settled = useSettled(text.trim(), TYPING_MS)
  const strong = local.filter((r) => r.score >= 80).length
  const wanted = settled.length >= 3 && strong < GEO_BELOW && !flightAsked(settled)
  const geo = useQuery({
    queryKey: ['geocode', settled.toLowerCase()],
    queryFn: ({ signal }) =>
      getJson<{ results?: GeoHit[] }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(settled)}&count=10&language=id&countryCode=ID`, signal),
    enabled: wanted,
    staleTime: 24 * 3600_000,
  })
  const fresh = settled === text.trim()
  const far = useMemo(() => (fresh && wanted ? geoResults(geo.data?.results ?? [], local) : []), [geo.data, local, fresh, wanted])
  const offline = geo.fetchStatus === 'paused'
  return { results: [...local, ...far], searching: !offline && (!fresh || geo.isFetching), failed: geo.isError, offline }
}

function boundsAround(airport: LonLat, code: string): [LonLat, LonLat] {
  const points = [
    airport,
    ...aircraft
      .live(Date.now())
      .filter(({ flight }) => servesAirport(flight, code))
      .map(({ flight }): LonLat => [flight.lon, flight.lat]),
  ]
  const lons = points.map(([lon]) => lon)
  const lats = points.map(([, lat]) => lat)
  return [
    [Math.min(...lons) - 0.3, Math.min(...lats) - 0.3],
    [Math.max(...lons) + 0.3, Math.max(...lats) + 0.3],
  ]
}

function choose(r: Result) {
  const store = useStore.getState()
  const { target } = r
  if (target.kind === 'item') store.select({ kind: 'item', layer: target.layer, id: target.id }, -1)
  else if (target.kind === 'place') store.select({ kind: 'point', lat: target.lat, lon: target.lon }, target.zoom)
  else {
    if (target.kind === 'airport') store.openAirport(target.filter)
    else store.showLayers(viewLayers(target.layer))
    if (target.kind !== 'airport') camera.touched = true
    if (target.kind === 'layerAt') camera.go([target.lon, target.lat], target.zoom)
    else camera.fit(target.kind === 'layer' ? INDONESIA : boundsAround([target.lon, target.lat], target.filter.code), 1100, 48, 9)
  }
}

export interface SearchState {
  text: string
  setText: (text: string) => void
  input: RefObject<HTMLInputElement | null>
  listId: string
  active: number
  results: Result[]
  searching: boolean
  failed: boolean
  offline: boolean
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  finish: (r: Result) => void
  setActive: (i: number) => void
}

export function useSearch(close: () => void, land: () => void): SearchState {
  const [text, setRaw] = useState('')
  const [chosen, setChosen] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const { results, searching, failed, offline } = useResults(text)
  const open = useStore((s) => s.searching)
  const active = Math.max(
    0,
    results.findIndex((r) => r.key === chosen),
  )
  const setActive = (i: number) => setChosen(results[Math.max(0, Math.min(results.length - 1, i))]?.key ?? '')

  useEffect(() => {
    if (!open) setRaw('')
  }, [open])

  const wasOpen = useRef(open)
  const landing = useRef(land)
  landing.current = land
  useEffect(() => {
    const closed = wasOpen.current && !open
    wasOpen.current = open
    if (!closed) return
    const frame = requestAnimationFrame(() => {
      if (isFocusLost()) landing.current()
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  const finish = (r: Result) => {
    choose(r)
    useStore.setState({ searching: false })
    input.current?.blur()
  }

  return {
    text,
    setText: (next) => {
      setRaw(next)
      setChosen('')
    },
    input,
    listId,
    active,
    results,
    searching,
    failed,
    offline,
    setActive,
    finish,
    onKeyDown: (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive(active + 1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive(active - 1)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const picked = results[active]
        if (picked) finish(picked)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (text) setRaw('')
        else {
          input.current?.blur()
          close()
        }
      }
    },
  }
}

export function SearchInput({ search, placeholder, onUse }: { search: SearchState; placeholder: string; onUse?: () => void }) {
  const listed = search.results.length > 0
  return (
    <input
      ref={search.input}
      className={styles.input}
      type="text"
      maxLength={LONGEST_SEARCH}
      name="pantau-search"
      role="combobox"
      aria-label="Search a place, flight, volcano, road camera or word such as gempa"
      aria-expanded={listed}
      aria-controls={search.listId}
      aria-autocomplete="list"
      aria-activedescendant={listed ? `${search.listId}-${search.active}` : undefined}
      placeholder={placeholder}
      value={search.text}
      onChange={(e) => {
        onUse?.()
        search.setText(e.target.value)
      }}
      onClick={onUse}
      onFocus={(e) => {
        warmSearch()
        e.currentTarget.select()
      }}
      onKeyDown={search.onKeyDown}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="search"
    />
  )
}

export function SearchResults({ search }: { search: SearchState }) {
  const { results, listId, active, text } = search
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const typed = text.trim().length >= 2
  const flight = flightAsked(text.trim())

  if (!typed)
    return (
      <div className={styles.start}>
        <p>Any city or village, a flight number, an airline, a volcano, a landmark. Indonesian words work too.</p>
        <div className={styles.examples}>
          {EXAMPLES.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => {
                search.setText(word)
                search.input.current?.focus()
              }}
            >
              {word}
            </button>
          ))}
        </div>
      </div>
    )

  return (
    <>
      <p className="sr-only" role="status">
        {search.searching ? 'Searching' : results.length === 1 ? '1 result' : `${results.length} results`}
      </p>
      {results.length === 0 && (
        <p className={styles.empty}>
          {search.searching ? 'Searching' : search.offline ? 'You are offline. Only saved flights, volcanoes and larger towns can be found.' : search.failed ? 'Place search is not answering. Flights, volcanoes and cities still work.' : flight ? missingFlight(flight, flightFeed()) : `Nothing found for “${text.trim()}”. Check the spelling or try a bigger place nearby.`}
        </p>
      )}
      <ul ref={list} id={listId} role="listbox" aria-label="Search results" className={styles.list}>
        {results.map((r, i) => (
          <li
            key={r.key}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className={styles.option}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => search.finish(r)}
            onPointerMove={() => search.setActive(i)}
          >
            <span className={styles.mark}>{r.look ? <Mark {...r.look} size={26} /> : r.layer ? <LayerMark id={r.layer} size={26} /> : <MapPin size={24} weight="fill" aria-hidden="true" />}</span>
            <span className={styles.text}>
              <span className={styles.label}>{r.label}</span>
              <span className={styles.hint}>{r.hint}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
