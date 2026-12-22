import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { CaretLeft, CaretRight, ClockCounterClockwise, Pause, Play } from '@phosphor-icons/react'
import { bareClock, dateAt, homeZone } from '../lib/time'
import { REDUCED_MOTION, useMedia } from '../lib/useMedia'
import { advance, gates, offsetLabel, positionOf, timeOf, useTimeline, type TrackId } from '../time/timeline'
import styles from './Timeline.module.css'

const EMIT_MS = 50
const HOLD_MS = 1400
const WAIT_MS = 15_000
const STALL_MS = 400

function usePlayback() {
  const playing = useTimeline((s) => s.playing)
  const active = useTimeline((s) => s.active)

  useEffect(() => {
    if (!playing || !active) return
    const first = useTimeline.getState()
    const track = first.tracks[active]
    if (!track) return
    const end = track.times.length - 1
    let at = positionOf(track, first.positions[active])
    if (at >= end - 0.01) at = 0
    first.seek(active, at)
    let last = performance.now()
    let emitted = 0
    let heldSince = 0
    let blockedSince = 0
    let frame = 0
    const run = (now: number) => {
      frame = requestAnimationFrame(run)
      const seconds = Math.min(0.1, (now - last) / 1000)
      last = now
      const state = useTimeline.getState()
      const live = state.tracks[active]
      if (!live || document.visibilityState !== 'visible') return
      const end = live.times.length - 1
      if (at >= end) {
        if (state.positions[active] !== end) state.seek(active, end)
        heldSince ||= now
        if (now - heldSince < HOLD_MS) return
        heldSince = 0
        at = 0
      } else {
        const next = advance(live, at, seconds)
        const step = Math.floor(next)
        if (step > Math.floor(at) && gates[active] && !gates[active](step)) {
          blockedSince ||= now
          if (!state.stalled && now - blockedSince > STALL_MS) useTimeline.setState({ stalled: true })
          if (now - blockedSince < WAIT_MS) return
        }
        blockedSince = 0
        if (state.stalled) useTimeline.setState({ stalled: false })
        at = next
      }
      if (now - emitted < EMIT_MS) return
      const shown = live.smooth ? at : Math.floor(at)
      if (state.positions[active] !== shown) state.seek(active, shown)
      emitted = now
    }
    frame = requestAnimationFrame(run)
    return () => {
      cancelAnimationFrame(frame)
      useTimeline.setState({ stalled: false })
    }
  }, [playing, active])
}

export function Timeline() {
  usePlayback()
  const { tracks, positions, active, playing, play, pause, seek, choose } = useTimeline()
  const trouble = useTimeline((s) => (s.active ? s.troubles[s.active] : undefined))
  const loading = useTimeline((s) => s.stalled || (!!s.active && !!s.waiting[s.active]))
  const bar = useRef<HTMLDivElement>(null)
  const reduced = useMedia(REDUCED_MOTION)
  const track = active ? tracks[active] : undefined
  const shown = !!track && track.times.length >= 2

  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    const report = () => useTimeline.setState({ height: el.offsetHeight })
    report()
    const watcher = new ResizeObserver(report)
    watcher.observe(el)
    return () => {
      watcher.disconnect()
      useTimeline.setState({ height: 0 })
    }
  }, [shown])

  if (!active || !track || !shown) return null

  const zone = homeZone
  const position = positionOf(track, positions[active])
  const time = timeOf(track, position)
  const offset = (time - Date.now()) / 60_000
  const resting = positions[active] === undefined
  const end = track.times.length - 1
  const others = (Object.keys(tracks) as TrackId[]).length > 1
  const move = (to: number) => {
    pause()
    seek(active, Math.max(0, Math.min(end, to)))
  }
  const label = trouble ? trouble : loading ? 'loading the picture' : track.smooth ? offsetLabel(offset) : resting || position >= end ? 'latest radar' : offsetLabel(offset)

  return (
    <div ref={bar} className={styles.bar} role="group" aria-label={`${track.label}, choose the time`}>
      {others && (
        <div className={styles.tabs}>
          {(Object.entries(tracks) as [TrackId, typeof track][]).map(([id, t]) => (
            <button key={id} type="button" aria-pressed={id === active} onClick={() => choose(id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className={styles.row}>
        {reduced ? (
          <>
            <button type="button" className={styles.button} onClick={() => move(Math.round(position) - 1)} aria-label="Earlier">
              <CaretLeft size={20} weight="bold" aria-hidden="true" />
            </button>
            <button type="button" className={styles.button} onClick={() => move(Math.round(position) + 1)} aria-label="Later">
              <CaretRight size={20} weight="bold" aria-hidden="true" />
            </button>
          </>
        ) : (
          <button type="button" className={styles.button} data-main onClick={() => (playing ? pause() : play(active))} aria-label={playing ? 'Pause' : `Play ${track.label.toLowerCase()}`}>
            {playing ? <Pause size={20} weight="fill" aria-hidden="true" /> : <Play size={20} weight="fill" aria-hidden="true" />}
          </button>
        )}
        <div className={styles.middle}>
          <p className={styles.when}>
            <strong className="num">
              {bareClock(time, zone)} {zone}
            </strong>
            <span data-trouble={!!trouble}>{label}</span>
          </p>
          <input
            type="range"
            min={0}
            max={end}
            step={track.smooth ? 0.25 : 1}
            value={position}
            onChange={(e) => move(Number(e.target.value))}
            aria-label={`${track.label} time`}
            aria-valuetext={`${dateAt(time, zone)}, ${label}`}
            style={{ '--share': `${(position / end) * 100}%` } as CSSProperties}
          />
        </div>
        {!resting && (
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              pause()
              seek(active, undefined)
            }}
            aria-label={track.smooth ? 'Back to now' : 'Back to the latest radar'}
          >
            <ClockCounterClockwise size={20} weight="bold" aria-hidden="true" />
          </button>
        )}
      </div>
      <p className={styles.credit}>{track.credit}</p>
    </div>
  )
}
