import { useCallback, useEffect, useRef } from 'react'
import type { GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import type { LayerId } from '../layers/registry'
import { useStore } from '../state/store'
import type { LonLat } from './camera'
import { firstCountryLabelLayer, firstLabelLayer, interactiveLayers, useMap } from './context'
import { settle } from './focus'

type DataLayer = Exclude<LayerSpecification, { type: 'background' }>
export type LayerSpec = DataLayer extends infer L ? (L extends DataLayer ? Omit<L, 'source'> : never) : never

interface Options {
  owner: LayerId
  sourceId: string
  source?: Partial<GeoJSONSourceSpecification>
  layers: LayerSpec[]
  data?: FeatureCollection
  visible: boolean
  interactive?: string[]
  belowLabels?: 'dots'
  belowCountryLabels?: string[]
  moving?: boolean
}

export const emptyCollection: FeatureCollection = { type: 'FeatureCollection', features: [] }

const NONE: string[] = []

export function useMapLayer({ owner, sourceId, source, layers, data, visible, interactive = NONE, belowLabels, belowCountryLabels = NONE, moving }: Options) {
  const map = useMap()
  const sourceRef = useRef(source)
  const layersRef = useRef(layers)
  layersRef.current = layers
  const interactiveKey = interactive.join(',')
  const loweredKey = belowCountryLabels.join(',')

  useEffect(() => {
    if (!map) return
    map.addSource(sourceId, { type: 'geojson', data: emptyCollection, promoteId: 'id', ...sourceRef.current })
    const lowered = loweredKey.split(',')
    const beforeOf = (layer: LayerSpec) => {
      if (lowered.includes(layer.id)) return firstCountryLabelLayer(map)
      return belowLabels && layer.type === 'circle' ? firstLabelLayer(map) : undefined
    }
    for (const layer of layersRef.current) map.addLayer({ ...layer, source: sourceId, metadata: { pantau: owner } } as LayerSpecification, beforeOf(layer))
    const names = interactiveKey ? interactiveKey.split(',') : []
    for (const id of names) interactiveLayers.set(id, owner)
    const added = layersRef.current.map((l) => l.id)
    return () => {
      for (const id of names) interactiveLayers.delete(id)
      if (!map.style) return
      for (const id of added) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
  }, [map, sourceId, owner, belowLabels, loweredKey, interactiveKey])

  const push = useCallback(
    (next: FeatureCollection) => {
      const target = map?.getSource(sourceId) as GeoJSONSource | undefined
      target?.setData(next)
    },
    [map, sourceId],
  )

  useEffect(() => {
    if (map && data) push(data)
  }, [map, data, push])

  const selection = useStore((s) => (s.selection?.kind === 'item' && s.selection.layer === owner ? s.selection : null))
  useEffect(() => {
    if (!map || moving || !selection || !data) return
    const feature = data.features.find((f) => f.geometry.type === 'Point' && String(f.properties?.id) === selection.id)
    if (!feature || feature.geometry.type !== 'Point') return
    const at = feature.geometry.coordinates as LonLat
    const ring = map.getSource('selection') as GeoJSONSource | undefined
    ring?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { icon: 'ring', size: feature.properties?.ring ?? 1 } }] })
    settle(selection, at)
  }, [map, moving, selection, data])

  useEffect(() => {
    if (!map) return
    for (const layer of layersRef.current) map.setLayoutProperty(layer.id, 'visibility', visible ? 'visible' : 'none')
  }, [map, visible])

  useEffect(() => {
    if (!map) return
    for (const layer of layers) {
      if (!map.getLayer(layer.id)) continue
      if ('filter' in layer && layer.filter) map.setFilter(layer.id, layer.filter as never)
      for (const [key, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, key as never, value as never)
      for (const [key, value] of Object.entries(layer.layout ?? {})) if (key !== 'visibility') map.setLayoutProperty(layer.id, key as never, value as never)
    }
  }, [map, layers])

  return push
}
