import type { Map as MapLibre } from 'maplibre-gl'
import { lookOf, type Look } from '../layers/looks'
import type { LayerId } from '../layers/registry'
import { openRect } from './viewport'
import { camera } from './camera'
import { interactiveLayers } from './context'

export interface ViewItem {
  layer: LayerId
  id: string
  title: string
  look: Look
  weight: number
}

export interface ViewGroup {
  layer: LayerId
  items: ViewItem[]
}

const RANK: LayerId[] = ['quakes', 'volcanoes', 'smoke', 'karhutla', 'reports', 'air', 'flights', 'ships', 'satellites', 'fires', 'firecrews', 'cameras']

export function groupsInView(map: MapLibre, first?: LayerId): ViewGroup[] {
  const ids = [...interactiveLayers.keys()].filter((id) => map.getLayer(id))
  if (ids.length === 0) return []
  const canvas = map.getCanvas()
  const open = openRect({ width: canvas.clientWidth, height: canvas.clientHeight }, camera.currentInsets)
  const seen = new Map<string, ViewItem>()
  const found = map.queryRenderedFeatures(
    [
      [open.left, open.top],
      [open.right, open.bottom],
    ],
    { layers: ids },
  )
  for (const f of found) {
    const layer = interactiveLayers.get(f.layer.id)
    const id = f.properties?.id
    if (!layer || id === undefined) continue
    const key = `${layer}:${id}`
    if (seen.has(key)) continue
    seen.set(key, { layer, id: String(id), title: String(f.properties?.title ?? id), look: lookOf(layer, f.properties), weight: Number(f.properties?.weight ?? f.properties?.rank ?? f.properties?.frp ?? 0) })
  }
  const items = [...seen.values()].sort((a, b) => b.weight - a.weight)
  const order = first ? [first, ...RANK.filter((id) => id !== first)] : RANK
  return order.map((layer) => ({ layer, items: items.filter((i) => i.layer === layer) })).filter((g) => g.items.length > 0)
}
