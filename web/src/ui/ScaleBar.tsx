import { formatNumber } from '../lib/format'
import { useStore } from '../state/store'
import styles from './ScaleBar.module.css'

const STEPS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
const MAX_PX = 110

export function ScaleBar() {
  const view = useStore((s) => s.view)
  if (!view) return null
  const kmPerPx = (78.27151696 * Math.cos((view.center[1] * Math.PI) / 180)) / 2 ** view.zoom
  const km = [...STEPS].reverse().find((s) => s / kmPerPx <= MAX_PX) ?? STEPS[0]
  return (
    <p className={styles.scale} style={{ width: km / kmPerPx }}>
      <span className="num">{km < 1 ? `${km * 1000} m` : `${formatNumber(km)} km`}</span>
    </p>
  )
}
