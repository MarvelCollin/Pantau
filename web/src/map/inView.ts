import type { Map as MapLibre } from 'maplibre-gl'
import type { LayerId } from '../layers/registry'
import { openRect } from './viewport'
import { camera } from './camera'
import { interactiveLayers } from './context'

export interface ViewItem {
  layer: LayerId
  id: string
  title: string
}

const RANK: LayerId[] = ['quakes', 'volcanoes', 'smoke', 'karhutla', 'reports', 'air', 'flights', 'ships', 'satellites', 'fires', 'firecrews', 'cameras']
const PER_LAYER = 6

export function itemsInView(map: MapLibre): ViewItem[] {
  const ids = [...interactiveLayers.keys()].filter((id) => map.getLayer(id))
  if (ids.length === 0) return []
  const canvas = map.getCanvas()
  const open = openRect({ width: canvas.clientWidth, height: canvas.clientHeight }, camera.currentInsets)
  const seen = new Map<string, ViewItem>()
  const counts = new Map<LayerId, number>()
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
    if (seen.has(key) || (counts.get(layer) ?? 0) >= PER_LAYER) continue
    counts.set(layer, (counts.get(layer) ?? 0) + 1)
    seen.set(key, { layer, id: String(id), title: String(f.properties?.title ?? id) })
  }
  return [...seen.values()].sort((a, b) => RANK.indexOf(a.layer) - RANK.indexOf(b.layer))
}
