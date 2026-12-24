import { Warning, X } from '@phosphor-icons/react'
import { closing, focusMap, focusPanel } from '../lib/focus'
import { markSeen, useAlerts, useWarningWords } from '../now/alerts'
import { useStore } from '../state/store'
import styles from './MapUi.module.css'

export function WarningVoice() {
  return (
    <p role="alert" className="sr-only">
      {useWarningWords()}
    </p>
  )
}

export function WarningCard({ wide }: { wide?: boolean }) {
  const [first] = useAlerts()
  const select = useStore((s) => s.select)
  if (!first) return null
  return (
    <div className={`${styles.chip} ${styles.alert}`} data-wide={wide}>
      <button type="button" className={styles.chipMain} onClick={() => select({ kind: 'item', layer: first.layer, id: first.id }, -1)}>
        <Warning size={20} weight="fill" aria-hidden="true" />
        <span>
          {first.title}
          <small>{first.sub}</small>
        </span>
      </button>
      <button type="button" className={styles.chipEnd} onClick={closing(() => markSeen([first.key]), wide ? focusPanel : focusMap)} aria-label="Hide this warning">
        <X size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  )
}
