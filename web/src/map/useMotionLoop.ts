import { useEffect, useRef } from 'react'
import { useMap } from './context'

export function useMotionLoop(active: boolean, draw: (now: number) => number, wakeOn: unknown) {
  const map = useMap()
  const drawRef = useRef(draw)
  drawRef.current = draw

  useEffect(() => {
    if (!map || !active) return
    let timer = 0
    let frame = 0
    const run = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      if (document.visibilityState !== 'visible') return
      frame = requestAnimationFrame(() => {
        const wait = drawRef.current(Date.now())
        if (Number.isFinite(wait)) timer = window.setTimeout(run, Math.max(0, wait - 8))
      })
    }
    run()
    document.addEventListener('visibilitychange', run)
    map.on('moveend', run)
    map.on('pitchend', run)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', run)
      map.off('moveend', run)
      map.off('pitchend', run)
    }
  }, [map, active, wakeOn])
}
