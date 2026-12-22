import { useEffect } from 'react'
import { Marker } from 'maplibre-gl'
import { useMap } from './context'
import type { LonLat } from './camera'

export function useRipples(points: LonLat[]) {
  const map = useMap()
  const key = points.join('|')
  useEffect(() => {
    if (!map || !key) return
    const markers = points.map((at) => {
      const element = document.createElement('div')
      element.className = 'map-ripple'
      element.appendChild(document.createElement('div'))
      return new Marker({ element }).setLngLat(at).addTo(map)
    })
    return () => markers.forEach((m) => m.remove())
  }, [map, key])
}
