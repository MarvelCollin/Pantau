import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { camera } from '../map/camera'
import { useStore, type Detent } from '../state/store'
import { useTimeline } from '../time/timeline'
import { coverOf, flingTarget, sheetStops, type Stops } from './detents'
import { WarningCard } from '../ui/Warnings'
import { useCovered } from './useCovered'
import { setOpenArea } from './usePanel'
import styles from './Sheet.module.css'

const TOP_GAP = 60
const SEARCH_SPACE = 68
const PLAYER_GAP = 12
const order: Detent[] = ['peek', 'half', 'full']

interface Drag {
  startY: number
  startX: number
  from: number
  at: number
  time: number
  speed: number
  sideways: boolean
  mode: 'undecided' | 'sheet' | 'content'
}

let probe: HTMLElement | null = null

function safeTop(): number {
  if (!probe) {
    probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;top:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden'
    document.body.appendChild(probe)
  }
  return probe.offsetHeight
}

export function Sheet({ contentKey, children }: { contentKey: string; children: ReactNode }) {
  const detent = useStore((s) => s.detent)
  const setDetent = useStore((s) => s.setDetent)
  const hidden = useStore((s) => s.searching)
  const covered = useCovered()
  const busy = useStore((s) => !!s.selection || s.picks.length > 0)
  const player = useTimeline((s) => s.height)
  const calm = useRef(false)
  const painted = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const height = useRef(0)
  const [stops, setStops] = useState<Stops>({ peek: 148, half: 320, full: 600 })
  const shown = stops[detent]
  const live = useRef({ stops, shown })
  live.current = { stops, shown }
  const dragged = useRef(false)

  const measure = useCallback(() => {
    const el = root.current
    const content = inner.current
    if (!el || !content || !body.current) return
    const marked = content.querySelector<HTMLElement>('[data-peek]')
    const head = marked ? marked.getBoundingClientRect().bottom - content.getBoundingClientRect().top : 96
    const next = sheetStops(window.innerHeight, body.current.offsetTop + head, TOP_GAP + safeTop(), body.current.offsetTop + content.offsetHeight)
    setStops((old) => (old.peek === next.peek && old.half === next.half && old.full === next.full ? old : next))
  }, [])

  useLayoutEffect(() => {
    measure()
    const watcher = new ResizeObserver(measure)
    if (inner.current) watcher.observe(inner.current)
    window.addEventListener('resize', measure)
    return () => {
      watcher.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, contentKey])

  const place = useCallback((visible: number, moving: boolean) => {
    const el = root.current
    if (!el) return
    el.dataset.moving = String(moving || !painted.current)
    el.style.transform = `translate3d(0, ${live.current.stops.full - visible}px, 0)`
  }, [])

  useLayoutEffect(() => {
    const el = root.current
    if (el && painted.current && height.current && height.current !== stops.full) {
      place(height.current - new DOMMatrixReadOnly(getComputedStyle(el).transform).m42, true)
      void el.offsetHeight
    }
    height.current = stops.full
    if (drag.current?.mode !== 'sheet' && !dragged.current) place(shown, false)
    const top = SEARCH_SPACE + safeTop()
    const taken = player ? player + PLAYER_GAP : 0
    const cover = coverOf(window.innerHeight, shown, top, taken)
    const covered = cover === 'low' ? shown : Math.min(shown, stops.half)
    useStore.setState({ cover })
    setOpenArea({ left: 0, bottom: covered, top })
    camera.setInsets({ left: 0, right: 0, bottom: covered + taken, top }, calm.current && !busy)
    calm.current = !busy
  }, [shown, stops, place, busy, player])

  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        painted.current = true
        if (root.current) root.current.dataset.moving = 'false'
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => () => useStore.setState({ cover: 'low' }), [])

  useEffect(() => {
    if (detent !== 'full') body.current?.scrollTo({ top: 0 })
  }, [detent])

  useEffect(() => {
    const el = root.current
    const scroller = body.current
    if (!el || !scroller) return

    let held: EventTarget | null = null
    const release = () => {
      held?.removeEventListener('touchmove', orphaned)
      held?.removeEventListener('touchend', orphaned)
      held?.removeEventListener('touchcancel', orphaned)
      held = null
    }
    const start = (e: TouchEvent) => {
      release()
      if (e.touches.length !== 1) {
        if (drag.current?.mode === 'sheet') place(live.current.shown, false)
        drag.current = null
        return
      }
      const t = e.touches[0]
      drag.current = { startY: t.clientY, startX: t.clientX, from: live.current.shown, at: t.clientY, time: e.timeStamp, speed: 0, sideways: false, mode: 'undecided' }
      held = e.target
      held?.addEventListener('touchmove', orphaned)
      held?.addEventListener('touchend', orphaned)
      held?.addEventListener('touchcancel', orphaned)
    }
    const grab = (d: Drag, y: number, time: number) => {
      d.mode = 'sheet'
      d.from = live.current.shown
      d.startY = y
      d.at = y
      d.time = time
    }
    const move = (e: TouchEvent) => {
      const d = drag.current
      const t = e.touches[0]
      if (!d || !t) return
      const dy = t.clientY - d.startY
      const dx = t.clientX - d.startX
      if (d.mode === 'undecided') {
        if (Math.hypot(dx, dy) < 6) return
        const inBody = scroller.contains(e.target as Node)
        const scrolls = live.current.shown >= live.current.stops.full - 1 && inBody && (dy < 0 || scroller.scrollTop > 0)
        d.sideways = Math.abs(dx) > Math.abs(dy)
        if (d.sideways || scrolls) {
          d.mode = 'content'
          d.at = t.clientY
          return
        }
        grab(d, t.clientY, e.timeStamp)
        if (e.cancelable) e.preventDefault()
        return
      }
      if (d.mode === 'content' && !d.sideways && scroller.scrollTop <= 0 && t.clientY > d.at) {
        grab(d, t.clientY, e.timeStamp)
        return
      }
      if (d.mode !== 'sheet') {
        d.at = t.clientY
        return
      }
      if (e.cancelable) e.preventDefault()
      const elapsed = Math.max(1, e.timeStamp - d.time)
      d.speed = d.speed * 0.4 + ((t.clientY - d.at) / elapsed) * 0.6
      d.at = t.clientY
      d.time = e.timeStamp
      place(Math.max(72, Math.min(live.current.stops.full, d.from - (t.clientY - d.startY))), true)
    }
    const end = (e: TouchEvent) => {
      release()
      const d = drag.current
      drag.current = null
      if (d?.mode !== 'sheet') return
      const visible = d.from - (d.at - d.startY)
      const speed = e.timeStamp - d.time > 90 ? 0 : d.speed
      const next = flingTarget(visible, speed, live.current.stops)
      place(live.current.stops[next], false)
      setDetent(next)
    }
    const orphaned = (event: Event) => {
      const e = event as TouchEvent
      if (el.contains(e.target as Node)) return
      if (e.type === 'touchmove') move(e)
      else end(e)
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      release()
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [place, setDetent])

  const step = (by: 1 | -1) => setDetent(order[Math.max(0, Math.min(2, order.indexOf(detent) + by))])

  const onHandlePointer = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    const startY = e.clientY
    let at = startY
    const move = (ev: globalThis.PointerEvent) => {
      at = ev.clientY
      if (Math.abs(at - startY) > 4) dragged.current = true
      if (dragged.current) place(Math.max(72, Math.min(live.current.stops.full, shown - (at - startY))), true)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!dragged.current) return
      setTimeout(() => {
        dragged.current = false
      })
      const next = flingTarget(shown - (at - startY), 0, live.current.stops)
      place(live.current.stops[next], false)
      setDetent(next)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    step(e.key === 'ArrowUp' ? 1 : -1)
  }

  const onWheel = (e: WheelEvent) => {
    if (detent !== 'full' && e.deltaY > 8) setDetent('full')
  }

  const onFocus = (e: FocusEvent) => {
    if (detent === 'full' || !(e.target instanceof HTMLElement) || !e.target.matches(':focus-visible') || e.target.matches('#detail-title, #panel-title')) return
    if (e.target.getBoundingClientRect().bottom > window.innerHeight - 8) {
      const target = e.target
      setDetent('full')
      requestAnimationFrame(() => target.scrollIntoView({ block: 'center' }))
    }
  }

  return (
    <div ref={root} className={styles.sheet} style={{ height: stops.full }} data-detent={detent} data-hidden={hidden} inert={hidden} onWheel={onWheel} onFocus={onFocus}>
      <button
        type="button"
        className={styles.handle}
        aria-label={detent === 'full' ? 'Make the panel smaller' : 'Make the panel bigger'}
        aria-expanded={detent !== 'peek'}
        onClick={() => {
          if (!dragged.current) setDetent(detent === 'full' ? 'peek' : detent === 'half' ? 'full' : 'half')
        }}
        onKeyDown={onKeyDown}
        onPointerDown={onHandlePointer}
      />
      {covered.map && <WarningCard wide />}
      <div
        ref={body}
        id="panel"
        tabIndex={-1}
        className={styles.body}
        onClick={(e) => {
          if (detent === 'peek' && !(e.target as HTMLElement).closest('button, a, summary, input')) setDetent('half')
        }}
      >
        <div ref={inner} className={styles.inner}>
          {children}
        </div>
      </div>
    </div>
  )
}
