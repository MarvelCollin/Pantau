import type { ReactNode } from 'react'
import styles from './ListRow.module.css'

interface Props {
  mark?: ReactNode
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
  onClick: () => void
}

export function ListRow({ mark, title, sub, end, onClick }: Props) {
  return (
    <button type="button" className={styles.row} data-row={typeof title === 'string' ? title : undefined} onClick={onClick}>
      {mark && <span className={styles.mark}>{mark}</span>}
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        {sub && <span className={styles.sub}>{sub}</span>}
      </span>
      {end && <span className={styles.end}>{end}</span>}
    </button>
  )
}
