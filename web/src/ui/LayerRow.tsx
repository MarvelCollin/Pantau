import { prefetchLayer } from '../layers/prefetch'
import { refreshLayer } from '../layers/refresh'
import type { LayerInfo } from '../layers/registry'
import { useNow } from '../lib/useNow'
import { useOnline } from '../lib/useOnline'
import { useStore } from '../state/store'
import { Legend } from './Legend'
import { LayerMark } from './Mark'
import { statusText, type StatusText } from './statusText'
import { SwitchTrack } from './Switch'
import styles from './LayerRow.module.css'

export function LayerRow({ info, quiet }: { info: LayerInfo; quiet?: boolean }) {
  const on = useStore((s) => s.enabled.includes(info.id))
  const status = useStore((s) => s.status[info.id])
  const toggle = useStore((s) => s.toggleLayer)
  const online = useOnline()
  const now = useNow(10_000)
  const { text, trouble }: StatusText = on ? statusText(info.id, status, online, now) : { text: info.hint }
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
        <span className={styles.mark}>
          <LayerMark id={info.id} size={28} />
        </span>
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
