import styles from './MapTooltip.module.css'

export interface TooltipState {
  x: number
  y: number
  text: string
}

const EDGE = 340
const FLOOR = 60

export function MapTooltip({ x, y, text }: TooltipState) {
  const across = x > window.innerWidth - EDGE ? 'calc(-100% - 28px)' : '0px'
  const down = y > window.innerHeight - FLOOR ? 'calc(-100% - 28px)' : '0px'
  return (
    <div className={styles.tip} style={{ transform: `translate(${x + 14}px, ${y + 14}px) translate(${across}, ${down})` }} role="tooltip">
      {text}
    </div>
  )
}
