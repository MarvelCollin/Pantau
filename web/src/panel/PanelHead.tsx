import { ArrowLeft } from '@phosphor-icons/react'
import { useStore } from '../state/store'
import styles from './Panel.module.css'

export function PanelHead({ title }: { title: string }) {
  const open = useStore((s) => s.open)
  return (
    <header className={styles.head} data-peek>
      <button type="button" className={styles.round} onClick={() => open('home')} aria-label="Back">
        <ArrowLeft size={20} weight="bold" aria-hidden="true" />
      </button>
      <h2 id="panel-title" tabIndex={-1}>
        {title}
      </h2>
    </header>
  )
}
