import type { LayerId } from './registry'

export type ViewId = 'overview' | 'sky' | 'sea' | 'earth' | 'fire' | 'rain' | 'cameras'

export interface ViewInfo {
  id: ViewId
  label: string
  glyph: LayerId | 'overview'
  layers: LayerId[]
}

export const views: ViewInfo[] = [
  { id: 'overview', label: 'Overview', glyph: 'overview', layers: ['flights', 'quakes', 'volcanoes'] },
  { id: 'sky', label: 'Sky', glyph: 'satellites', layers: ['flights', 'satellites'] },
  { id: 'sea', label: 'Sea', glyph: 'ships', layers: ['ships'] },
  { id: 'earth', label: 'Earth', glyph: 'volcanoes', layers: ['quakes', 'volcanoes'] },
  { id: 'fire', label: 'Fire', glyph: 'karhutla', layers: ['karhutla', 'smoke', 'firecrews', 'air'] },
  { id: 'rain', label: 'Rain', glyph: 'reports', layers: ['weather', 'reports'] },
  { id: 'cameras', label: 'Cameras', glyph: 'cameras', layers: ['cameras'] },
]

export function matchingView(enabled: LayerId[]): ViewId | null {
  const found = views.find((v) => v.layers.length === enabled.length && v.layers.every((id) => enabled.includes(id)))
  return found?.id ?? null
}

export function viewFor(id: LayerId): ViewInfo {
  return views.find((v) => v.id !== 'overview' && v.layers.includes(id)) ?? views[0]
}
