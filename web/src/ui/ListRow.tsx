import type { ReactNode } from 'react'
import styles from './ListRow.module.css'

interface Props {
  mark?: ReactNode
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
  big?: boolean
  onClick?: () => void
}

export function ListRow({ mark, title, sub, end, big, onClick }: Props) {
  const parts = (
    <>
      {mark && <span className={styles.mark}>{mark}</span>}
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        {sub && <span className={styles.sub}>{sub}</span>}
      </span>
      {end && <span className={styles.end}>{end}</span>}
    </>
  )
  if (!onClick) return <div className={styles.row} data-big={big}>{parts}</div>
  return (
    <button type="button" className={styles.row} data-big={big} data-row={typeof title === 'string' ? title : undefined} onClick={onClick}>
      {parts}
    </button>
  )
}
