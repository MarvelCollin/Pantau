import type { ExpressionSpecification } from 'maplibre-gl'
import type { MarkerPalette } from './usePalette'
import type { LayerSpec } from './useMapLayer'

interface Dots {
  id: string
  radius: unknown
  color: unknown
  filter?: unknown
  opacity?: unknown
  sortKey?: unknown
}

function grow(radius: unknown, by: number): unknown {
  if (Array.isArray(radius) && radius[0] === 'interpolate') return radius.map((part, i) => (i > 3 && i % 2 === 0 ? grow(part, by) : part))
  return ['+', radius, by]
}

export function dotLayers({ id, radius, color, filter, opacity = 1, sortKey }: Dots, palette: MarkerPalette): LayerSpec[] {
  const shared = { type: 'circle', ...(filter ? { filter } : {}), layout: sortKey ? { 'circle-sort-key': sortKey } : {} }
  return [
    {
      ...shared,
      id,
      paint: {
        'circle-radius': radius,
        'circle-color': color,
        'circle-opacity': opacity,
        'circle-stroke-color': palette.line,
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 5.5, 1.5],
        'circle-stroke-opacity': opacity,
      },
    },
    {
      ...shared,
      id: `${id}-edge`,
      minzoom: 4.5,
      paint: {
        'circle-radius': grow(radius, 1.5),
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-color': palette.edge,
        'circle-stroke-width': 1,
        'circle-stroke-opacity': opacity,
      },
    },
  ] as LayerSpec[]
}

export function labelPaint(palette: MarkerPalette) {
  return { 'text-color': palette.text, 'text-halo-color': palette.halo, 'text-halo-width': 1.6 }
}

export function labelOffset(selected: string | null, ems: number): ExpressionSpecification {
  return ['case', ['==', ['to-string', ['get', 'id']], selected ?? ''], ['literal', [0, 2.1]], ['literal', [0, ems]]]
}
