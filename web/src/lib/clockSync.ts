import { serverClock } from '../motion/clock'
import { getJson } from './api'

const AGAIN_MS = 10 * 60_000
const RETRY_MS = 30_000
const SLOW_MS = 1500
const MOST_WAIT_MS = 10 * 60_000

export function keepServerTime(): () => void {
  let timer = 0
  let askedAt = -Infinity
  let stopped = false
  let again = RETRY_MS
  const ask = async () => {
    clearTimeout(timer)
    if (document.visibilityState !== 'visible') return
    const started = performance.now()
    askedAt = started
    let wait = again
    again = Math.min(MOST_WAIT_MS, again * 2)
    try {
      const { time } = await getJson<{ time: number }>('/api/health')
      const trip = performance.now() - started
      if (stopped) return
      if (trip < SLOW_MS) {
        serverClock.anchor(time + trip / 2, Date.now())
        wait = AGAIN_MS
        again = RETRY_MS
      } else serverClock.observe(time, Date.now())
    } catch {
      if (stopped) return
    }
    timer = window.setTimeout(ask, wait)
  }
  const wake = () => {
    if (document.visibilityState === 'visible' && performance.now() - askedAt > RETRY_MS) void ask()
  }
  void ask()
  document.addEventListener('visibilitychange', wake)
  return () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', wake)
  }
}
