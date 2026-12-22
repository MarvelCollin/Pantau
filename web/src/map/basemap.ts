import type { ExpressionSpecification, LayerSpecification, Map as MapLibre, RasterTileSource, StyleSpecification } from 'maplibre-gl'
import { basemapPalettes, type BasemapPalette, type ThemeName } from '../theme'
import baseStyle from './basemap-style.json'
import bordersUrl from './geo/borders.json?url'
import { overviewLabels } from './overview'

type Paint = Record<string, unknown>
type Rule = [RegExp, (p: BasemapPalette) => Paint]

const REGION: [number, number, number, number] = [84.1, -17.9, 150.9, 17.9]
const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'
const DROPPED = /^(overview-sea|overview-land|landcover_|park|landuse_residential|road_|waterway$|highway_minor$|highway_path$)/
const KEPT_FROM: Record<string, number> = {
  water: 7,
  highway_motorway_subtle: 7,
  highway_motorway_casing: 7,
  highway_motorway_inner: 7,
  highway_motorway_bridge_casing: 7,
  highway_motorway_bridge_inner: 7,
  highway_major_subtle: 8.5,
  tunnel_motorway_casing: 9,
  tunnel_motorway_inner: 9,
  label_other: 12.5,
  label_village: 10.5,
  label_state: 5,
  boundary_3: 10,
}

const fade = (from: number, to: number, peak = 1): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], from, 0, to, peak]

const rules: Rule[] = [
  [/^background$/, (p) => ({ 'background-color': p.water })],
  [/^terrain-shade$/, (p) => ({
    'hillshade-shadow-color': p.shadeDark,
    'hillshade-highlight-color': p.shadeLight,
    'hillshade-accent-color': p.shadeDark,
    'hillshade-exaggeration': fade(6, 8, p.shadeStrength),
  })],
  [/^water$/, (p) => ({ 'fill-color': p.shelf, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 9, 0.75, 11, 1] })],
  [/^shore$/, (p) => ({ 'line-color': p.shore })],
  [/^residential$/, (p) => ({ 'fill-color': p.built })],
  [/^river$/, (p) => ({ 'line-color': p.shelf })],
  [/^overview-borders$/, (p) => ({ 'line-color': p.boundary, 'line-opacity': 0.75 })],
  [/^building$/, (p) => ({ 'fill-color': p.building, 'fill-outline-color': p.roadCase })],
  [/^aeroway-area$/, (p) => ({ 'fill-color': p.built })],
  [/casing$/, (p) => ({ 'line-color': p.roadCase })],
  [/subtle$/, (p) => ({ 'line-color': p.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.6, 11, 1.8], 'line-opacity': 0.8 })],
  [/^(small-road|.*(inner|runway|taxiway))$/, (p) => ({ 'line-color': p.road })],
  [/^railway.*dashline$/, (p) => ({ 'line-color': p.land })],
  [/^railway/, (p) => ({ 'line-color': p.roadCase })],
  [/^boundary_3$/, (p) => ({ 'line-color': p.boundary, 'line-opacity': 0.3 })],
  [/^boundary/, (p) => ({ 'line-color': p.boundary, 'line-opacity': 0.75 })],
]

const symbolRules: Rule[] = [
  [/^water_name_overview$/, (p) => ({
    'text-color': ['case', ['get', 'deep'], p.deepLabel, p.waterLabel],
    'text-halo-color': ['case', ['get', 'deep'], p.deepHalo, p.waterHalo],
    'text-halo-width': 1.2,
  })],
  [/^water_name/, (p) => ({
    'text-color': ['step', ['zoom'], p.deepLabel, 8, p.waterLabel],
    'text-halo-color': ['step', ['zoom'], p.deepHalo, 8, p.waterHalo],
    'text-halo-width': 1.2,
  })],
  [/^label_overview_country$/, (p) => ({ 'text-color': ['case', ['==', ['get', 'rank'], 1], p.label, p.labelMuted], 'text-opacity': ['case', ['==', ['get', 'rank'], 1], 1, 0.72], 'text-halo-color': p.halo, 'text-halo-width': 1.4 })],
  [/^(waterway_line_label|highway-name|airport|label_overview_island|label_state|label_other|label_country)/, (p) => ({ 'text-color': p.labelMuted, 'text-halo-color': p.halo, 'text-halo-width': 1.4 })],
  [/^label_/, (p) => ({ 'text-color': p.label, 'text-halo-color': p.halo, 'text-halo-width': 1.4 })],
]

function paintFor(id: string, type: string, palette: BasemapPalette): Paint | undefined {
  const list = type === 'symbol' ? symbolRules : rules
  return list.find(([pattern]) => pattern.test(id))?.[1](palette)
}

const reliefFolder: Record<ThemeName, string> = { light: 'day', dark: 'night' }

function reliefTiles(theme: ThemeName): string[] {
  return [`${new URL(import.meta.env.BASE_URL, location.href).href}relief/${reliefFolder[theme]}/{z}/{x}/{y}.webp`]
}

function skyFor(p: BasemapPalette): StyleSpecification['sky'] {
  return {
    'sky-color': p.sky,
    'horizon-color': p.horizon,
    'fog-color': p.horizon,
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.6,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.7, 4, 0.5, 6, 0],
  }
}

const groundLayers: LayerSpecification[] = [
  { id: 'relief-world', type: 'raster', source: 'relief-world', paint: { 'raster-fade-duration': 0 } },
  { id: 'relief-region', type: 'raster', source: 'relief-region', paint: { 'raster-fade-duration': 150 } },
  {
    id: 'residential',
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': 'landuse',
    minzoom: 8,
    filter: ['==', ['get', 'class'], 'residential'],
    paint: { 'fill-opacity': fade(8, 10.5, 0.8) },
  },
  { id: 'terrain-shade', type: 'hillshade', source: 'shade-dem', minzoom: 6, paint: {} },
]

const smallRoads: LayerSpecification[] = [
  {
    id: 'shore',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'water',
    minzoom: 6,
    filter: ['==', ['get', 'class'], 'ocean'],
    paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 9, 1, 12, 0.8], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0, 7, 0.75, 10, 0.55, 13, 0] },
  },
  {
    id: 'river',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'waterway',
    minzoom: 9,
    paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 14, 2.5] },
  },
  {
    id: 'small-road',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    minzoom: 11.5,
    filter: ['match', ['get', 'class'], ['minor', 'service', 'track', 'path'], true, false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 12, 0.5, 17, 7], 'line-opacity': fade(11.5, 13, 0.9) },
  },
]

function restyleLabel(layer: LayerSpecification): LayerSpecification {
  if (layer.type !== 'symbol') return layer
  const layout = { ...layer.layout } as Record<string, unknown>
  delete layout['text-transform']
  if (/^water_name/.test(layer.id)) layout['text-font'] = ['Noto Sans Italic']
  if (/^label_(city|overview_city|country|overview_country)/.test(layer.id)) layout['text-font'] = ['Noto Sans Bold']
  if (layer.id === 'label_overview_country') layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 2, ['case', ['==', ['get', 'rank'], 1], 14, 11], 5, ['case', ['==', ['get', 'rank'], 1], 17, 14]]
  if (layer.id === 'label_overview_city') layout['text-size'] = 12.5
  if (/^label_(overview_city|city|town)/.test(layer.id)) {
    const far = layer.id === 'label_overview_city'
    layout['text-variable-anchor'] = far ? ['bottom', 'top', 'left', 'right', 'bottom-left', 'bottom-right', 'top-left', 'top-right'] : ['top', 'bottom', 'left', 'right']
    layout['text-radial-offset'] = far ? 1.1 : 0.55
    layout['text-justify'] = 'auto'
    delete layout['text-anchor']
    delete layout['text-offset']
  }
  if (layer.id === 'label_overview_island') layout['text-size'] = 13
  if (layer.id === 'water_name_overview') layout['text-size'] = 13
  const next = { ...layer, layout } as LayerSpecification & { filter?: unknown }
  if (/^label_country/.test(layer.id)) next.filter = ['all', layer.filter, ['!=', ['get', 'iso_a2'], 'ID']]
  return next as LayerSpecification
}

export function buildStyle(theme: ThemeName): StyleSpecification {
  const palette = basemapPalettes[theme]
  const base = structuredClone(baseStyle) as unknown as StyleSpecification
  const tileSize = devicePixelRatio > 1.25 ? 256 : 512
  const relief = { type: 'raster' as const, tiles: reliefTiles(theme), tileSize }
  const dem = { type: 'raster-dem' as const, tiles: [TERRAIN_TILES], encoding: 'terrarium' as const, tileSize: 512, maxzoom: 12 }
  const kept = base.layers
    .filter((l) => l.id !== 'background' && !DROPPED.test(l.id))
    .map((l) => restyleLabel(KEPT_FROM[l.id] ? { ...l, minzoom: KEPT_FROM[l.id] } : l))
  const cityLabel = kept.findIndex((l) => l.id === 'label_overview_city')
  kept.push({ ...kept[cityLabel], id: 'label_overview_largest', minzoom: 2.2, maxzoom: 3.8, filter: ['all', ['==', ['get', 'kind'], 'city'], ['==', ['get', 'rank'], 1]] } as LayerSpecification)
  const splitAt = kept.findIndex((l) => l.id === 'building')
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background' },
    ...groundLayers,
    ...kept.slice(0, splitAt),
    ...smallRoads,
    ...kept.slice(splitAt),
  ]
  for (const layer of layers) {
    const paint = paintFor(layer.id, layer.type, palette)
    if (paint) (layer as { paint?: Paint }).paint = { ...layer.paint, ...paint }
  }
  const borders = base.sources['overview-borders'] as { data?: unknown }
  borders.data = new URL(bordersUrl, location.href).href
  const labels = base.sources['overview-labels'] as { data?: unknown }
  labels.data = overviewLabels
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: base.glyphs,
    sky: skyFor(palette),
    sources: {
      openmaptiles: base.sources.openmaptiles,
      'overview-borders': base.sources['overview-borders'],
      'overview-labels': base.sources['overview-labels'],
      'relief-world': { ...relief, maxzoom: 3, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Terrain Tiles</a>' },
      'relief-region': { ...relief, minzoom: 4, maxzoom: 6, bounds: REGION },
      'shade-dem': { ...dem, attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">Mapterhorn</a>' },
      'terrain-dem': dem,
    },
    layers,
  }
}

export function applyBasemap(map: MapLibre, theme: ThemeName) {
  const palette = basemapPalettes[theme]
  for (const id of ['relief-world', 'relief-region']) {
    ;(map.getSource(id) as RasterTileSource | undefined)?.setTiles(reliefTiles(theme))
  }
  const sky = skyFor(palette)
  if (sky) map.setSky(sky)
  for (const layer of map.getStyle().layers) {
    if (typeof layer.metadata === 'object' && layer.metadata && 'pantau' in layer.metadata) continue
    const paint = paintFor(layer.id, layer.type, palette)
    if (!paint) continue
    for (const [key, value] of Object.entries(paint)) map.setPaintProperty(layer.id, key as never, value as never)
  }
}
