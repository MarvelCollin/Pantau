import { prefetchLayer } from '../layers/prefetch'
import { refreshLayer } from '../layers/refresh'
import type { LayerInfo } from '../layers/registry'
import { formatAgo, formatNumber } from '../lib/format'
import { useOnline } from '../lib/useOnline'
import { useStore, type LayerStatus } from '../state/store'
import { Legend } from './Legend'
import { LayerMark } from './Mark'
import { SwitchTrack } from './Switch'
import styles from './LayerRow.module.css'

function statusText(info: LayerInfo, status: LayerStatus | undefined, on: boolean, online: boolean): { text: string; trouble?: boolean } {
  if (!on) return { text: info.hint }
  if (!status || status.state === 'loading' || status.state === 'idle') return { text: online ? 'Loading' : 'Needs a connection' }
  const count = status.count === undefined ? (status.note ?? 'On') : `${formatNumber(status.count)} ${status.note ?? 'shown'}`
  if (status.state === 'needs_key') return { text: 'Not available right now', trouble: true }
  if (status.state === 'error' && !status.fetchedAt) return { text: 'The source is not answering, so nothing is shown', trouble: true }
  if (status.state === 'error' || status.state === 'stale') return { text: `${count}. Late, from ${formatAgo(status.fetchedAt!)}`, trouble: true }
  return { text: count }
}

export function LayerRow({ info, quiet }: { info: LayerInfo; quiet?: boolean }) {
  const on = useStore((s) => s.enabled.includes(info.id))
  const status = useStore((s) => s.status[info.id])
  const toggle = useStore((s) => s.toggleLayer)
  const { text, trouble } = statusText(info, status, on, useOnline())
  const id = `layer-${info.id}`

  return (
    <li className={styles.item}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={info.label}
        aria-describedby={id}
        className={styles.row}
        onClick={() => toggle(info.id)}
        onPointerEnter={() => !on && prefetchLayer(info.id)}
        onFocus={() => !on && prefetchLayer(info.id)}
      >
        <LayerMark id={info.id} size={28} />
        <span className={styles.text}>
          <span className={styles.label}>{info.label}</span>
          <span id={id} className={styles.status} data-trouble={trouble}>
            {text}
          </span>
        </span>
        <SwitchTrack on={on} />
      </button>
      {on && trouble && !quiet && status?.fetchedAt !== undefined && status.state !== 'needs_key' && (
        <button type="button" className={styles.retry} onClick={() => refreshLayer(info.id)}>
          Try again
          <span className="sr-only"> to load {info.label.toLowerCase()}</span>
        </button>
      )}
      {on && (
        <div className={styles.legend}>
          <Legend id={info.id} label={info.label} />
        </div>
      )}
    </li>
  )
}
