import { useEffect, useState } from 'react'
import type { Map as MapLibre } from 'maplibre-gl'
import { useStore } from '../state/store'

const SETTLE_MS = 150
const FLAT_PITCH = 1

export function useRaised(map: MapLibre | null): boolean {
  const tilted = useStore((s) => s.tilted)
  const [raised, setRaised] = useState(tilted)

  useEffect(() => {
    if (tilted) {
      setRaised(true)
      return
    }
    if (!map) return
    const check = () => {
      if (map.getPitch() < FLAT_PITCH || !map.isMoving()) setRaised(false)
    }
    const timer = setTimeout(check, SETTLE_MS)
    map.on('move', check)
    map.on('moveend', check)
    return () => {
      clearTimeout(timer)
      map.off('move', check)
      map.off('moveend', check)
    }
  }, [map, tilted])

  return raised || tilted
}
