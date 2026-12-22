import type { LayerId } from '../layers/registry'
import { shapes, type Shape } from '../map/shapes'
import styles from './Mark.module.css'

const layerShapes: Record<LayerId, Shape> = {
  flights: 'jet',
  ships: 'ship',
  satellites: 'satellite',
  quakes: 'quake',
  volcanoes: 'volcano',
  fires: 'flame',
  karhutla: 'flame',
  smoke: 'cloud',
  firecrews: 'flag',
  reports: 'drop',
  weather: 'rain',
  air: 'wind',
  cameras: 'camera',
}

export function Mark({ shape, color, size = 22, faded }: { shape: Shape; color: string; size?: number; faded?: boolean }) {
  return (
    <svg className={styles.mark} viewBox="-2 -2 28 28" width={size} height={size} aria-hidden="true" data-faded={faded}>
      <path d={shapes[shape]} fill={color} fillRule="evenodd" />
    </svg>
  )
}

export function LayerMark({ id, size, color }: { id: LayerId; size?: number; color?: string }) {
  return <Mark shape={layerShapes[id]} color={color ?? `var(--c-${id})`} size={size} />
}
