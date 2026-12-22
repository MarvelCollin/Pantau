import { create } from 'zustand'
import { defaultLayers, layerIds, type LayerId } from '../layers/registry'
import { readAddress, writeAddress } from '../map/address'
import { camera, type View } from '../map/camera'
import type { ThemeChoice, ThemeName } from '../theme'

export type LayerState = 'idle' | 'loading' | 'ready' | 'stale' | 'error' | 'needs_key'

export interface LayerStatus {
  state: LayerState
  count?: number
  fetchedAt?: number
  note?: string
}

export interface ItemSelection {
  kind: 'item'
  layer: LayerId
  id: string
}

export type Selection = ItemSelection | { kind: 'point'; lat: number; lon: number } | null

export interface Pick extends ItemSelection {
  title: string
  level?: number
  shape?: string
  at?: number
}

export interface ViewState {
  center: [number, number]
  zoom: number
  bounds: [number, number, number, number]
}

export interface AirportFilter {
  code: string
  label: string
}

export type Route = 'home' | 'layers' | 'about' | 'airport'
export type Detent = 'peek' | 'half' | 'full'
export type Follow = 'off' | 'on' | 'paused'

export interface Arrival {
  key: string
  zoom?: number
}

interface Store {
  theme: ThemeName
  themeChoice: ThemeChoice
  enabled: LayerId[]
  selection: Selection
  arrival: Arrival | null
  picks: Pick[]
  route: Route
  detent: Detent
  searching: boolean
  follow: Follow
  tilted: boolean
  orbiting: string | null
  bearing: number
  airportFilter: AirportFilter | null
  status: Partial<Record<LayerId, LayerStatus>>
  view: ViewState | null
  setTheme: (choice: ThemeChoice) => void
  setLayers: (ids: LayerId[]) => void
  toggleLayer: (id: LayerId) => void
  select: (selection: Selection, zoom?: number) => void
  offer: (picks: Pick[]) => void
  arrived: (key: string) => Arrival | null
  open: (route: Route) => void
  setDetent: (detent: Detent) => void
  setSearching: (on: boolean, asPage?: boolean) => void
  setFollow: (follow: Follow) => void
  setTilted: (on: boolean) => void
  openAirport: (filter: AirportFilter) => void
  showLayers: (layers: LayerId[]) => void
  setStatus: (id: LayerId, status: LayerStatus) => void
  setView: (view: ViewState) => void
}

const THEME_KEY = 'pantau-theme'
const darkQuery = matchMedia('(prefers-color-scheme: dark)')

export function selectionKey(selection: Selection): string {
  if (!selection) return ''
  return selection.kind === 'item' ? `${selection.layer}:${selection.id}` : `point:${selection.lat.toFixed(3)},${selection.lon.toFixed(3)}`
}

function readLayers(): LayerId[] {
  const raw = new URLSearchParams(location.search).get('layers')
  if (raw === null) return defaultLayers
  const known = raw.split(',').filter((v): v is LayerId => (layerIds as string[]).includes(v))
  return known.length === 0 && raw !== '' ? defaultLayers : known
}

function readSelection(): Selection {
  const raw = new URLSearchParams(location.search).get('focus')
  if (!raw) return null
  const [layer, ...rest] = raw.split(':')
  const id = rest.join(':')
  if (layer === 'point') {
    const [lat, lon] = id.split(',').map(Number)
    const valid = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180
    return valid ? { kind: 'point', lat, lon } : null
  }
  if (!(layerIds as string[]).includes(layer) || !id) return null
  return { kind: 'item', layer: layer as LayerId, id }
}

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

function resolveTheme(choice: ThemeChoice): ThemeName {
  if (choice !== 'system') return choice
  return darkQuery.matches ? 'dark' : 'light'
}

function applyTheme(theme: ThemeName) {
  document.documentElement.dataset.theme = theme
}

function buildUrl(enabled: LayerId[], selection: Selection): string {
  const params = new URLSearchParams(location.search)
  params.set('layers', enabled.join(','))
  if (selection) params.set('focus', selectionKey(selection))
  else params.delete('focus')
  const query = params.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')
  return `${location.pathname}?${query}${location.hash}`
}

type Page = 'base' | 'panel' | 'detail'

interface Entry {
  pantau: Page
  depth: number
  view?: View
  detent?: Detent
  airport?: AirportFilter
  listDepth?: number
}

function entry(): Entry {
  const state = history.state as Partial<Entry> | null
  return { ...state, pantau: state?.pantau ?? 'base', depth: state?.depth ?? 0 }
}

function writeUrl(enabled: LayerId[], selection: Selection) {
  history.replaceState(entry(), '', buildUrl(enabled, selection))
}

function step(page: Page, url: string, detent: Detent, list?: AirportFilter) {
  const from = entry()
  if (from.depth === 0 || from.airport) camera.touched = false
  history.replaceState({ ...from, view: camera.view, detent } satisfies Entry, '')
  const depth = from.depth + 1
  const airport = list ?? from.airport
  history.pushState({ pantau: page, depth, ...(airport ? { airport, listDepth: list ? depth : from.listDepth } : {}) } satisfies Entry, '', url)
}

function toList(url: string): boolean {
  const { depth, listDepth } = entry()
  if (listDepth === undefined || depth <= listDepth) return false
  closing = true
  history.replaceState(entry(), '', url)
  history.go(listDepth - depth)
  return true
}

function swap(page: Page, url: string, list?: AirportFilter) {
  const { depth, view } = entry()
  history.replaceState({ pantau: page, depth, view, ...(list ? { airport: list, listDepth: depth } : {}) } satisfies Entry, '', url)
}

let closing = false

function toBase(url: string) {
  if (closing) {
    history.replaceState(entry(), '', url)
    return
  }
  const { depth } = entry()
  closing = depth > 0
  history.replaceState(entry(), '', url)
  if (depth > 0) history.go(-depth)
}

function withLayerOf(enabled: LayerId[], selection: Selection): LayerId[] {
  if (selection?.kind !== 'item' || enabled.includes(selection.layer)) return enabled
  return [...enabled, selection.layer]
}

const firstChoice = readChoice()
const firstSelection = readSelection()
const firstEntry = entry()
const firstLayers = withLayerOf(readLayers(), firstSelection)
applyTheme(resolveTheme(firstChoice))

export const useStore = create<Store>((set, get) => ({
  theme: resolveTheme(firstChoice),
  themeChoice: firstChoice,
  enabled: firstLayers,
  selection: firstSelection,
  arrival: firstSelection ? { key: selectionKey(firstSelection), zoom: location.hash.includes('view=') ? undefined : -1 } : null,
  picks: [],
  route: firstEntry.pantau === 'panel' && firstEntry.airport ? 'airport' : 'home',
  detent: firstSelection ? 'half' : 'peek',
  searching: false,
  follow: 'off',
  tilted: false,
  orbiting: null,
  bearing: 0,
  airportFilter: firstEntry.airport ?? null,
  status: {},
  view: null,
  setTheme: (choice) => {
    try {
      if (choice === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, choice)
    } catch {
      set({ themeChoice: choice })
    }
    const theme = resolveTheme(choice)
    applyTheme(theme)
    set({ theme, themeChoice: choice })
  },
  setLayers: (enabled) => {
    const { selection } = get()
    const keep = selection?.kind === 'item' && !enabled.includes(selection.layer) ? null : selection
    set({ enabled, selection: keep, picks: [], ...(keep === selection ? {} : { follow: 'off' }) })
    if (selection && !keep) toBase(buildUrl(enabled, null))
    else writeUrl(enabled, keep)
  },
  toggleLayer: (id) => {
    const { enabled, setLayers } = get()
    setLayers(enabled.includes(id) ? enabled.filter((l) => l !== id) : [...enabled, id])
  },
  select: (selection, zoom) => {
    const { selection: previous, enabled: before, detent, picks } = get()
    const open = previous !== null || picks.length > 0
    const enabled = withLayerOf(before, selection)
    const key = selectionKey(selection)
    set({
      selection,
      enabled,
      picks: [],
      searching: false,
      follow: 'off',
      arrival: selection ? { key, zoom } : null,
      detent: selection ? 'half' : detent === 'full' ? 'half' : open ? 'peek' : detent,
    })
    const url = buildUrl(enabled, selection)
    const page = entry().pantau
    if (!selection) {
      if (!open) writeUrl(enabled, null)
      else if (!toList(url)) toBase(url)
    } else if (page === 'panel' && !entry().airport) {
      set({ airportFilter: null })
      swap('detail', url)
    } else if (page !== 'detail' || selectionKey(previous) !== key) step('detail', url, detent)
  },
  offer: (picks) => {
    const { enabled, detent } = get()
    const url = buildUrl(enabled, null)
    set({ selection: null, arrival: null, follow: 'off', picks, detent: 'half', searching: false })
    if (entry().pantau === 'panel' && !entry().airport) swap('panel', url)
    else step('panel', url, detent)
  },
  openAirport: (airportFilter) => {
    const { enabled: before, detent } = get()
    const enabled: LayerId[] = before.includes('flights') ? before : [...before, 'flights']
    set({ airportFilter, enabled, route: 'airport', selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: 'half' })
    const url = buildUrl(enabled, null)
    if (entry().pantau === 'base') step('panel', url, detent, airportFilter)
    else swap('panel', url, airportFilter)
  },
  arrived: (key) => {
    const { arrival } = get()
    if (!arrival || arrival.key !== key) return null
    set({ arrival: null })
    return arrival
  },
  showLayers: (enabled) => {
    set({ enabled, route: 'home', airportFilter: null, selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: 'half' })
    toBase(buildUrl(enabled, null))
  },
  open: (route) => {
    const url = buildUrl(get().enabled, null)
    const { detent } = get()
    set({ route, airportFilter: null, selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: route === 'about' ? 'full' : 'half' })
    if (route === 'home') toBase(url)
    else if (entry().pantau === 'base') step('panel', url, detent)
    else swap('panel', url)
  },
  setDetent: (detent) => set({ detent }),
  setSearching: (searching, asPage) => {
    if (get().searching === searching) return
    set({ searching })
    if (!asPage) return
    if (searching) step('panel', buildUrl(get().enabled, get().selection), get().detent)
    else if (entry().pantau === 'panel') history.back()
  },
  setFollow: (follow) => set(follow === 'on' ? { follow, detent: 'peek' } : { follow }),
  setTilted: (tilted) => set({ tilted }),
  setStatus: (id, status) => {
    const current = get().status[id]
    const same =
      current && current.state === status.state && current.count === status.count && current.fetchedAt === status.fetchedAt && current.note === status.note
    if (!same) set({ status: { ...get().status, [id]: status } })
  },
  setView: (view) => set({ view }),
}))

export function useLayerOn(id: LayerId): boolean {
  return useStore((s) => s.enabled.includes(id))
}

export function useSelectedId(layer: LayerId): string | null {
  return useStore((s) => (s.selection?.kind === 'item' && s.selection.layer === layer ? s.selection.id : null))
}

darkQuery.addEventListener('change', () => {
  const { themeChoice, setTheme } = useStore.getState()
  if (themeChoice === 'system') setTheme('system')
})

window.addEventListener('popstate', () => {
  const state = useStore.getState()
  const closed = closing
  const selection = closed ? null : readSelection()
  closing = false
  const typed = history.state === null ? readAddress(location.hash) : null
  const { pantau, depth, view, detent, airport } = entry()
  const enabled = withLayerOf(state.enabled, selection)
  const onList = pantau === 'panel' && !!airport
  const route = onList ? 'airport' : pantau === 'base' ? 'home' : state.route
  const moved = selectionKey(selection) !== selectionKey(state.selection)
  const returns = !!view && !camera.touched
  useStore.setState({
    enabled,
    searching: false,
    picks: [],
    airportFilter: airport ?? null,
    route,
    ...(moved
      ? {
          selection,
          follow: 'off' as const,
          arrival: selection ? { key: selectionKey(selection), zoom: view ? undefined : -1 } : null,
        }
      : {}),
    ...(moved || closed || route !== state.route ? { detent: selection || onList || (closed && detent === 'full') ? ('half' as const) : (detent ?? 'peek') } : {}),
  })
  if (typed) camera.back([...typed.center, typed.zoom])
  else if (returns) camera.back(view)
  if (depth === 0) camera.touched = false
  const here = camera.view
  const hash = here ? writeAddress({ center: [here[0], here[1]], zoom: here[2], bearing: 0, pitch: 0 }) : location.hash
  history.replaceState(entry(), '', `${buildUrl(enabled, selection).split('#')[0]}${hash}`)
})
