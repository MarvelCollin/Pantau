import type { Shape } from '../map/shapes'
import type { LayerId } from './registry'

export interface Look {
  shape: Shape
  color: string
  faded?: boolean
}

export type Traits = Record<string, unknown>

const planeTones: Record<string, string> = { air: 'var(--c-flights)', ground: 'var(--muted)', military: 'var(--c-volcanoes)', emergency: 'var(--lvl-4)' }
const heatTones: Record<string, string> = { h: 'var(--lvl-4)', m: 'var(--lvl-3)', l: 'var(--lvl-2)', v: 'var(--muted)' }
const airTones: Record<string, string> = { good: 'var(--lvl-1)', moderate: 'var(--air-moderate)', unhealthy: 'var(--lvl-3)', very_unhealthy: 'var(--lvl-4)', hazardous: 'var(--air-hazardous)', none: 'var(--muted)' }
const reportShapes: Record<string, Shape> = { flood: 'drop', haze: 'cloud', fire: 'flame', volcano: 'volcano', earthquake: 'quake', wind: 'wind' }
const crewShapes: Record<string, Shape> = { post: 'flag', suppression: 'drop', groundcheck: 'check' }

export function reportShape(type: unknown): Shape {
  return reportShapes[String(type)] ?? 'drop'
}

const looks: Record<LayerId, (traits: Traits) => Look> = {
  flights: ({ shape, tone }) => ({ shape: (shape as Shape | undefined) ?? 'jet', color: planeTones[String(tone)] ?? planeTones.air }),
  ships: ({ known, moving }) => ({ shape: known === 0 ? 'dot' : 'ship', color: 'var(--c-ships)', faded: moving === 0 }),
  satellites: () => ({ shape: 'satellite', color: 'var(--c-satellites)' }),
  quakes: ({ recent }) => ({ shape: 'dot', color: 'var(--c-quakes)', faded: recent === 0 }),
  volcanoes: ({ level }) => ({ shape: 'volcano', color: level ? `var(--lvl-${level})` : 'var(--c-volcanoes)' }),
  fires: () => ({ shape: 'dot', color: 'var(--c-fires)' }),
  karhutla: ({ conf }) => ({ shape: 'dot', color: heatTones[String(conf)] ?? 'var(--c-karhutla)' }),
  smoke: () => ({ shape: 'dot', color: 'var(--lvl-4)' }),
  firecrews: ({ kind }) => ({ shape: crewShapes[String(kind)] ?? 'flag', color: 'var(--c-firecrews)' }),
  reports: ({ type }) => ({ shape: reportShape(type), color: 'var(--c-reports)' }),
  weather: () => ({ shape: 'pin', color: 'var(--action)' }),
  air: ({ cat }) => ({ shape: 'tile', color: airTones[String(cat)] ?? 'var(--c-air)' }),
  cameras: ({ state }) => ({ shape: 'camera', color: state === 'off' ? 'var(--muted)' : 'var(--c-cameras)', faded: state === 'off' }),
}

export function lookOf(layer: LayerId, traits: Traits = {}): Look {
  return looks[layer](traits)
}
