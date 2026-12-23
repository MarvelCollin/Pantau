import { useEffect } from 'react'
import type { Map as MapLibre } from 'maplibre-gl'
import { useStore } from '../state/store'
import { camera } from './camera'
import { liftOverRim } from './rim'

const MARKS = ['volcanoes-icon', 'selection-ring']

export function useRimLift(map: MapLibre | null) {
  const orbiting = useStore((s) => s.orbiting !== null)
  const volcano = useStore((s) => (s.selection?.kind === 'item' && s.selection.layer === 'volcanoes' ? s.selection.id : null))

  useEffect(() => {
    const at = camera.stand
    if (!map || orbiting || !volcano || !camera.onStage || !at) return
    const raise = (lift: number) => {
      if (!map.style) return
      for (const id of MARKS) if (map.getLayer(id)) map.setLayoutProperty(id, 'symbol-height-offset', id === 'selection-ring' ? lift : ['case', ['==', ['get', 'id'], volcano], lift, 0])
    }
    const measure = () => raise(map.getTerrain() ? liftOverRim(at, (spot) => map.queryTerrainElevation(spot) ?? 0) : 0)
    measure()
    map.on('terrain', measure)
    return () => {
      map.off('terrain', measure)
      raise(0)
    }
  }, [map, orbiting, volcano])
}
