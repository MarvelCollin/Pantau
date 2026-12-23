import { useEffect, useRef } from 'react'
import { camera } from './camera'
import { useMap } from './context'

export function useMotionLoop(active: boolean, draw: (now: number) => number, wakeOn: unknown, everyMove = false) {
  const map = useMap()
  const drawRef = useRef(draw)
  drawRef.current = draw

  useEffect(() => {
    if (!map || !active) return
    let timer = 0
    let frame = 0
    const run = () => {
      clearTimeout(timer)
      if (frame || document.visibilityState !== 'visible') return
      frame = requestAnimationFrame(() => {
        frame = 0
        const wait = drawRef.current(Date.now())
        if (Number.isFinite(wait)) timer = window.setTimeout(run, Math.max(0, wait - 8))
      })
    }
    const moved = () => {
      if (everyMove || !camera.gliding) run()
    }
    run()
    document.addEventListener('visibilitychange', run)
    map.on('moveend', moved)
    map.on('pitchend', run)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', run)
      map.off('moveend', moved)
      map.off('pitchend', run)
    }
  }, [map, active, wakeOn, everyMove])
}
