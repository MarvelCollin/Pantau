import { create } from 'zustand'
import type { Look } from '../layers/looks'
import { defaultLayers, layerIds, type LayerId } from '../layers/registry'
import { readAddress, writeAddress } from '../map/address'
import { INDONESIA, camera, type Lean, type View } from '../map/camera'
import type { ThemeChoice, ThemeName } from '../theme'

export type LayerState = 'idle' | 'loading' | 'ready' | 'stale' | 'error' | 'needs_key'

export interface LayerStatus {
  state: LayerState
  count?: number
  fetchedAt?: number
  note?: string
  missing?: string[]
}

export interface ItemSelection {
  kind: 'item'
  layer: LayerId
  id: string
}

export type Selection = ItemSelection | { kind: 'point'; lat: number; lon: number } | null

export interface Pick extends ItemSelection {
  title: string
  look?: Look
  at?: number
}

export interface ViewState {
  center: [number, number]
  zoom: number
  bounds: [number, number, number, number]
  share: number
}

export interface AirportFilter {
  code: string
  label: string
}

export type Route = 'home' | 'layers' | 'about' | 'airport'
export type Detent = 'peek' | 'half' | 'full'
export type Cover = 'low' | 'high' | 'whole'
export type Follow = 'off' | 'on' | 'paused'

export interface Arrival {
  key: string
  zoom?: number
}

interface Store {
  theme: ThemeName
  themeChoice: ThemeChoice
  enabled: LayerId[]
  borrowed: LayerId | null
  selection: Selection
  arrival: Arrival | null
  picks: Pick[]
  spot: [number, number] | null
  route: Route
  detent: Detent
  cover: Cover
  searching: boolean
  follow: Follow
  tilted: boolean
  orbiting: string | null
  mountainReady: boolean
  bearing: number
  airportFilter: AirportFilter | null
  status: Partial<Record<LayerId, LayerStatus>>
  view: ViewState | null
  setTheme: (choice: ThemeChoice) => void
  setLayers: (ids: LayerId[]) => void
  toggleLayer: (id: LayerId) => void
  select: (selection: Selection, zoom?: number) => void
  offer: (picks: Pick[], spot: [number, number]) => void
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
  lean?: Lean
  typed?: boolean
  detent?: Detent
  airport?: AirportFilter
  listDepth?: number
  route?: Route
  picks?: Pick[]
  spot?: [number, number] | null
}

function entry(): Entry {
  const state = history.state as Partial<Entry> | null
  return { ...state, pantau: state?.pantau ?? 'base', depth: state?.depth ?? 0 }
}

function leave(url: string) {
  const left = entry()
  const pantau = left.pantau !== 'detail' ? left.pantau : left.airport ? 'panel' : 'base'
  history.replaceState({ ...left, pantau, view: undefined } satisfies Entry, '', url)
}

function writeUrl(enabled: LayerId[], selection: Selection) {
  history.replaceState(entry(), '', buildUrl(enabled, selection))
}

function listOf({ airport, listDepth }: Entry): Partial<Entry> {
  return airport ? { airport, listDepth } : {}
}

function overlaid(): boolean {
  const { pantau, depth, listDepth } = entry()
  return pantau === 'panel' && depth !== listDepth
}

function step(page: Page, url: string, detent: Detent, rest: Partial<Entry> = {}) {
  const from = entry()
  if (from.depth === 0 || from.airport) camera.touched = false
  pasted = false
  history.replaceState({ ...from, view: camera.view, lean: camera.lean, detent } satisfies Entry, '')
  history.pushState({ pantau: page, depth: from.depth + 1, ...listOf(from), ...rest } satisfies Entry, '', url)
}

function toList(url: string): boolean {
  const { depth, listDepth } = entry()
  if (listDepth === undefined || depth <= listDepth) return false
  closing = true
  leave(url)
  history.go(listDepth - depth)
  return true
}

function swap(page: Page, url: string, rest: Partial<Entry> = {}) {
  const { depth, view, lean } = entry()
  history.replaceState({ pantau: page, depth, view, lean, ...rest } satisfies Entry, '', url)
}

let closing = false
let staying: 'still' | 'again' | null = null

function stepBackHere(steps: number, how: 'still' | 'again') {
  staying = how
  history.go(-steps)
}

function toBase(url: string) {
  if (closing) {
    history.replaceState(entry(), '', url)
    return
  }
  const { depth } = entry()
  closing = depth > 0
  if (closing) leave(url)
  else history.replaceState(entry(), '', url)
  if (depth > 0) history.go(-depth)
}

function lend(enabled: LayerId[], borrowed: LayerId | null, selection: Selection) {
  const own = borrowed ? enabled.filter((id) => id !== borrowed) : enabled
  const needed = selection?.kind === 'item' && !own.includes(selection.layer) ? selection.layer : null
  return { own, lent: { enabled: needed ? [...own, needed] : own, borrowed: needed } }
}

function pageOf({ pantau, airport, route }: Entry): Route {
  if (pantau !== 'panel') return 'home'
  return airport ? 'airport' : (route ?? 'home')
}

const firstChoice = readChoice()
const firstSelection = readSelection()
const firstEntry = entry()
let pasted = firstEntry.typed === true
const firstPicks = (!firstSelection && firstEntry.picks) || []
const firstRoute = pageOf(firstEntry)
applyTheme(resolveTheme(firstChoice))

export const useStore = create<Store>((set, get) => ({
  theme: resolveTheme(firstChoice),
  themeChoice: firstChoice,
  ...lend(readLayers(), null, firstSelection).lent,
  selection: firstSelection,
  arrival: firstSelection ? { key: selectionKey(firstSelection), zoom: location.hash.includes('view=') ? undefined : -1 } : null,
  picks: firstPicks,
  spot: firstEntry.spot ?? null,
  route: firstRoute,
  detent: firstSelection || firstPicks.length > 0 || firstRoute !== 'home' ? 'half' : 'peek',
  cover: 'low',
  searching: false,
  follow: 'off',
  tilted: false,
  orbiting: null,
  mountainReady: false,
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
    set({ enabled, borrowed: null, selection: keep, picks: [], ...(keep === selection ? {} : { follow: 'off' }) })
    if (selection && !keep) toBase(buildUrl(enabled, null))
    else writeUrl(enabled, keep)
  },
  toggleLayer: (id) => {
    const { enabled, setLayers } = get()
    setLayers(enabled.includes(id) ? enabled.filter((l) => l !== id) : [...enabled, id])
  },
  select: (selection, zoom) => {
    const { selection: previous, enabled, borrowed, detent, picks, route, searching } = get()
    const open = previous !== null || picks.length > 0
    const { own, lent } = lend(enabled, borrowed, selection)
    const key = selectionKey(selection)
    const from = entry()
    set({
      ...lent,
      selection,
      picks: [],
      searching: false,
      follow: 'off',
      arrival: selection ? { key, zoom } : null,
      route: selection || !open ? route : from.airport ? 'airport' : 'home',
      detent: selection ? 'half' : detent === 'full' ? 'half' : open ? 'peek' : detent,
    })
    const url = buildUrl(own, selection)
    if (!selection) {
      if (!open) writeUrl(own, null)
      else if (!toList(url)) toBase(url)
    } else if (searching && overlaid() && selectionKey(previous) === key) {
      stepBackHere(1, 'again')
    } else if (overlaid()) {
      if (!from.airport) set({ airportFilter: null })
      swap('detail', url, listOf(from))
    } else if (selectionKey(previous) !== key) step('detail', url, detent)
  },
  offer: (picks, spot) => {
    const { enabled, borrowed, detent, route } = get()
    const { own, lent } = lend(enabled, borrowed, null)
    const url = buildUrl(own, null)
    set({ ...lent, selection: null, arrival: null, follow: 'off', picks, spot, detent: 'half', searching: false })
    if (overlaid()) swap('panel', url, { ...listOf(entry()), route, picks, spot })
    else step('panel', url, detent, { route, picks, spot })
  },
  openAirport: (airportFilter) => {
    const { enabled: before, borrowed, detent } = get()
    const { own } = lend(before, borrowed, null)
    const enabled: LayerId[] = own.includes('flights') ? own : [...own, 'flights']
    set({ airportFilter, enabled, borrowed: null, route: 'airport', selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: 'half' })
    const url = buildUrl(enabled, null)
    const { pantau, depth, airport, listDepth } = entry()
    if (airport?.code === airportFilter.code && listDepth !== undefined && depth > listDepth) stepBackHere(depth - listDepth, 'again')
    else if (pantau === 'base') step('panel', url, detent, { airport: airportFilter, listDepth: depth + 1 })
    else swap('panel', url, { airport: airportFilter, listDepth: depth })
  },
  arrived: (key) => {
    const { arrival } = get()
    if (!arrival || arrival.key !== key) return null
    set({ arrival: null })
    return arrival
  },
  showLayers: (enabled) => {
    set({ enabled, borrowed: null, route: 'home', airportFilter: null, selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: 'half' })
    toBase(buildUrl(enabled, null))
  },
  open: (route) => {
    const { enabled, borrowed, detent } = get()
    const { own, lent } = lend(enabled, borrowed, null)
    const url = buildUrl(own, null)
    set({ ...lent, route, airportFilter: null, selection: null, arrival: null, follow: 'off', picks: [], searching: false, detent: route === 'about' ? 'full' : 'half' })
    if (route === 'home') toBase(url)
    else if (entry().pantau === 'base') step('panel', url, detent, { route })
    else swap('panel', url, { route })
  },
  setDetent: (detent) => set({ detent }),
  setSearching: (searching, asPage) => {
    const { searching: before, enabled, borrowed, selection, detent, route } = get()
    if (before === searching) return
    set({ searching })
    if (!asPage) return
    if (searching) step('panel', buildUrl(lend(enabled, borrowed, null).own, selection), detent, { route })
    else if (entry().pantau === 'panel') stepBackHere(1, 'still')
  },
  setFollow: (follow) => set(follow === 'on' ? { follow, detent: 'peek' } : { follow }),
  setTilted: (tilted) => set({ tilted }),
  setStatus: (id, status) => {
    const current = get().status[id]
    const same =
      current && current.state === status.state && current.count === status.count && current.fetchedAt === status.fetchedAt && current.note === status.note && current.missing?.join() === status.missing?.join()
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
  const stay = staying
  staying = null
  const typed = history.state === null ? readAddress(location.hash) : null
  const here = entry()
  const { depth, view, lean, detent, airport } = here
  const linked = typed ?? (pasted || (here.typed && !view) ? readAddress(location.hash) : null)
  const { own, lent } = lend(state.enabled, state.borrowed, selection)
  const picks = (!selection && here.picks) || []
  const route = pageOf(here)
  const moved = selectionKey(selection) !== selectionKey(state.selection)
  const turned = moved || closed || route !== state.route || picks.length !== state.picks.length
  const listed = !!selection || picks.length > 0 || route === 'airport'
  const stays = stay ?? (state.searching && !moved && !closed ? 'still' : null)
  const returns = !!view && !camera.touched && !stays
  useStore.setState({
    ...lent,
    searching: false,
    picks,
    spot: here.spot ?? null,
    airportFilter: airport ?? null,
    route,
    ...(moved
      ? {
          selection,
          follow: 'off' as const,
          arrival: selection ? { key: selectionKey(selection), zoom: view || linked ? undefined : -1 } : null,
        }
      : {}),
    ...(turned ? { detent: listed || (closed && detent === 'full') ? ('half' as const) : (detent ?? (route === 'home' ? 'peek' : 'half')) } : {}),
  })
  if (linked) camera.visit(linked)
  else if (pasted) camera.fit(INDONESIA)
  else if (returns) camera.back(view, lean)
  if (depth === 0) camera.touched = false
  const seen = linked ? undefined : camera.address
  const hash = seen ? writeAddress(seen) : location.hash
  const left = entry()
  if (typed) left.typed = true
  if (stays === 'again') Object.assign(left, selection ? { view: undefined } : { view: camera.view, lean: camera.lean })
  pasted = left.typed === true
  history.replaceState(left, '', `${buildUrl(own, selection).split('#')[0]}${hash}`)
})
