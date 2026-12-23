import { ALL_AIR_ZOOM, airCategories } from '../layers/air'
import { smokeAirMissing } from '../layers/missing'
import type { LayerId } from '../layers/registry'
import type { Shape } from '../map/shapes'
import { useStore } from '../state/store'
import { Mark } from './Mark'
import styles from './Legend.module.css'

interface Item {
  shape: Shape | 'line' | 'dots' | 'haze'
  color: string
  label: string
  size?: number
  faded?: boolean
}

const c = (id: LayerId) => `var(--c-${id})`

const legends: Partial<Record<LayerId, Item[]>> = {
  flights: [
    { shape: 'jet', color: c('flights'), label: 'In the air' },
    { shape: 'jet', color: 'var(--c-volcanoes)', label: 'Military' },
    { shape: 'jet', color: 'var(--lvl-4)', label: 'Emergency' },
    { shape: 'jet', color: 'var(--muted)', label: 'On the ground' },
  ],
  ships: [
    { shape: 'ship', color: c('ships'), label: 'Moving' },
    { shape: 'ship', color: c('ships'), label: 'Stopped', faded: true },
    { shape: 'dot', color: c('ships'), label: 'Direction unknown', size: 16 },
  ],
  satellites: [
    { shape: 'line', color: c('satellites'), label: 'Where it was' },
    { shape: 'dots', color: c('satellites'), label: 'Where it goes' },
  ],
  quakes: [
    { shape: 'dot', color: c('quakes'), label: 'M 3', size: 14 },
    { shape: 'dot', color: c('quakes'), label: 'M 5', size: 30 },
    { shape: 'dot', color: c('quakes'), label: 'M 7', size: 58 },
    { shape: 'dot', color: c('quakes'), label: 'Older than a day', size: 18, faded: true },
  ],
  volcanoes: [
    { shape: 'volcano', color: 'var(--lvl-1)', label: 'Level 1, Normal' },
    { shape: 'volcano', color: 'var(--lvl-2)', label: '2, Waspada' },
    { shape: 'volcano', color: 'var(--lvl-3)', label: '3, Siaga' },
    { shape: 'volcano', color: 'var(--lvl-4)', label: '4, Awas' },
  ],
  fires: [
    { shape: 'dot', color: c('fires'), label: 'Weak heat', size: 13 },
    { shape: 'dot', color: c('fires'), label: 'Strong heat', size: 24 },
  ],
  karhutla: [
    { shape: 'dot', color: 'var(--lvl-4)', label: 'Very likely fire', size: 20 },
    { shape: 'dot', color: 'var(--lvl-3)', label: 'Likely', size: 17 },
    { shape: 'dot', color: 'var(--lvl-2)', label: 'Unsure', size: 14 },
    { shape: 'dot', color: 'var(--muted)', label: 'Volcano or industrial heat', size: 14 },
  ],
  smoke: [
    { shape: 'dot', color: 'var(--lvl-4)', label: 'Large fire area', size: 34 },
    { shape: 'dots', color: c('smoke'), label: 'Path in 24 hours' },
    { shape: 'haze', color: '', label: 'Smoke in the air' },
  ],
  firecrews: [
    { shape: 'flag', color: c('firecrews'), label: 'Post' },
    { shape: 'drop', color: c('firecrews'), label: 'Firefighting' },
    { shape: 'check', color: c('firecrews'), label: 'Ground check', size: 18 },
  ],
  reports: [
    { shape: 'drop', color: c('reports'), label: 'Flood' },
    { shape: 'flame', color: c('reports'), label: 'Fire' },
    { shape: 'cloud', color: c('reports'), label: 'Haze' },
    { shape: 'wind', color: c('reports'), label: 'Wind' },
    { shape: 'volcano', color: c('reports'), label: 'Volcano' },
    { shape: 'quake', color: c('reports'), label: 'Earthquake' },
  ],
  air: Object.values(airCategories).map((a) => ({ shape: 'tile' as const, color: `var(${a.color})`, label: a.en, size: 18 })),
  cameras: [
    { shape: 'camera', color: c('cameras'), label: 'Working' },
    { shape: 'camera', color: 'var(--muted)', label: 'Offline', faded: true },
  ],
}

function Swatch({ item }: { item: Item }) {
  if (item.shape === 'haze') return <span className={styles.haze} aria-hidden="true" />
  if (item.shape === 'line' || item.shape === 'dots')
    return (
      <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden="true">
        <path d="M2 8h20" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={item.shape === 'dots' ? '0.1 6' : undefined} />
      </svg>
    )
  if (item.shape === 'dot') {
    const across = Math.round((item.size ?? 20) * 0.5)
    return <span className={styles.dot} data-faded={item.faded} style={{ width: across, height: across, background: item.color }} aria-hidden="true" />
  }
  return <Mark shape={item.shape} color={item.color} size={item.size ?? 20} faded={item.faded} />
}

export function Legend({ id, label }: { id: LayerId; label: string }) {
  const estimated = useStore((s) => !!s.status.weather?.note?.includes('satellite'))
  const clear = useStore((s) => smokeAirMissing(s.status.smoke?.missing))
  const far = useStore((s) => (s.view?.zoom ?? 0) < ALL_AIR_ZOOM)
  if (id === 'weather')
    return (
      <div className={styles.rains} role="img" aria-label="Rain key. Radar runs from blue for light rain to red for heavy rain. The fainter satellite estimate runs from green to red.">
        {(estimated ? (['radar', 'satellite'] as const) : (['radar'] as const)).map((kind) => (
          <div key={kind} className={styles.rain}>
            <span className={styles.source}>{kind === 'radar' ? 'Radar' : 'Satellite'}</span>
            <span>Light</span>
            <span className={styles[kind]} />
            <span>Heavy</span>
          </div>
        ))}
      </div>
    )
  const items = legends[id]?.filter((item) => item.shape !== 'haze' || !clear)
  if (!items) return null
  return (
    <ul className={styles.legend} aria-label={`${label}, what the marks mean`}>
      {items.map((item) => (
        <li key={item.label} className={styles.item}>
          <Swatch item={item} />
          {item.label}
        </li>
      ))}
      {id === 'air' && far && <li className={styles.item}>Zoom in to see good and moderate air</li>}
    </ul>
  )
}
