import type { Map as MapLibre } from 'maplibre-gl'
import { cssVar } from '../theme'
import { shapes, type Shape } from './shapes'

const RATIO = Math.min(devicePixelRatio, 2) * 1.2
const BOX = 30
const RING = 52

type Tone = string

const tones: [Shape[], Record<string, Tone>][] = [
  [['jet', 'heavy', 'prop', 'light', 'heli', 'dot'], { air: '--c-flights', ground: '--muted', military: '--c-volcanoes', emergency: '--danger' }],
  [['ship', 'dot'], { ship: '--c-ships' }],
  [['satellite'], { satellite: '--c-satellites' }],
  [['volcano'], { l1: '--lvl-1', l2: '--lvl-2', l3: '--lvl-3', l4: '--lvl-4', old: '--muted' }],
  [['camera'], { on: '--c-cameras', off: '--muted' }],
  [['drop', 'cloud', 'flame', 'wind', 'volcano', 'quake'], { report: '--c-reports' }],
  [['flag', 'check', 'drop'], { crew: '--c-firecrews' }],
  [['arrow'], { smoke: '--c-smoke' }],
  [['airport'], { route: '--ink' }],
  [['tile'], { good: '--lvl-1', moderate: '--air-moderate', unhealthy: '--lvl-3', very_unhealthy: '--lvl-4', hazardous: '--air-hazardous', none: '--muted' }],
  [['pin'], { pin: '--action' }],
]

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas')
  el.width = Math.round(size * RATIO)
  el.height = Math.round(size * RATIO)
  const ctx = el.getContext('2d', { willReadFrequently: true })!
  ctx.scale(RATIO, RATIO)
  ctx.lineJoin = 'round'
  return [el, ctx]
}

function marker(shape: Shape, fill: string, line: string, edge: string): ImageData {
  const [el, ctx] = canvas(BOX)
  ctx.translate((BOX - 24) / 2, (BOX - 24) / 2)
  const path = new Path2D(shapes[shape])
  ctx.strokeStyle = edge
  ctx.lineWidth = 4.4
  ctx.stroke(path)
  ctx.strokeStyle = line
  ctx.lineWidth = 2.8
  ctx.stroke(path)
  ctx.fillStyle = fill
  ctx.fill(path, 'evenodd')
  return ctx.getImageData(0, 0, el.width, el.height)
}

function shadow(shape: Shape): ImageData {
  const [el, ctx] = canvas(BOX)
  ctx.translate((BOX - 24) / 2, (BOX - 24) / 2)
  ctx.filter = 'blur(2px)'
  ctx.fillStyle = 'rgba(4,14,18,0.8)'
  ctx.fill(new Path2D(shapes[shape]), 'evenodd')
  return ctx.getImageData(0, 0, el.width, el.height)
}

function ring(ink: string, line: string): ImageData {
  const [el, ctx] = canvas(RING)
  ctx.beginPath()
  ctx.arc(RING / 2, RING / 2, 21, 0, Math.PI * 2)
  ctx.strokeStyle = line
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.strokeStyle = ink
  ctx.lineWidth = 2.6
  ctx.stroke()
  return ctx.getImageData(0, 0, el.width, el.height)
}

export function registerIcons(map: MapLibre) {
  const dark = document.documentElement.dataset.theme === 'dark'
  const line = dark ? '#0d1b20' : '#ffffff'
  const edge = dark ? 'rgba(232,241,239,0.55)' : 'rgba(16,38,43,0.75)'
  const put = (name: string, image: ImageData) => {
    if (map.hasImage(name)) map.updateImage(name, image)
    else map.addImage(name, image, { pixelRatio: RATIO })
  }
  for (const [names, palette] of tones)
    for (const shape of names) for (const [tone, variable] of Object.entries(palette)) put(`${shape}-${tone}`, marker(shape, cssVar(variable), line, edge))
  for (const shape of ['jet', 'heavy', 'prop', 'light', 'heli', 'dot'] as const) put(`${shape}-shadow`, shadow(shape))
  put('ring', ring(cssVar('--ink'), dark ? 'rgba(13,27,32,0.8)' : 'rgba(255,255,255,0.9)'))
}
