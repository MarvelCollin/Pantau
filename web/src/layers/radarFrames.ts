import { useEffect, useState } from 'react'
import type { MapSourceDataEvent, Map as MapLibre } from 'maplibre-gl'
import { firstLabelLayer } from '../map/context'
import { gates } from '../time/timeline'

export interface Frame {
  time: number
  path: string
}

const OPACITY = 0.78
const AHEAD = 2
const RETRY_MS = 30_000
const WAITING_MS = 300

export function frameId(i: number) {
  return `radar-${i}`
}

export interface FrameState {
  broken: boolean
  waiting: boolean
}

const settled: FrameState = { broken: false, waiting: false }

export function framesNeeded(current: number, count: number, playing: boolean, shown: number): Set<number> {
  const needed = new Set([current])
  if (playing) for (let step = 1; step <= Math.min(AHEAD, count - 1); step++) needed.add((current + step) % count)
  if (shown >= 0 && shown < count) needed.add(shown)
  return needed
}

class FramePlayer {
  private map: MapLibre
  private count: number
  private report: (state: FrameState) => void
  private current = -1
  private playing = false
  private shown = -1
  private asked = new Set<number>()
  private failed = new Set<number>()
  private retry = 0
  private late = 0
  private waiting = false

  constructor(map: MapLibre, frames: Frame[], host: string, report: (state: FrameState) => void) {
    this.map = map
    this.count = frames.length
    this.report = report
    const before = firstLabelLayer(map)
    frames.forEach((f, i) => {
      const id = frameId(i)
      map.addSource(id, { type: 'raster', tiles: [`${host}${f.path}/512/{z}/{x}/{y}/2/1_1.png`], tileSize: 512, maxzoom: 7 })
      map.addLayer(
        { id, type: 'raster', source: id, metadata: { pantau: 'weather' }, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 0, delay: 0 }, 'raster-fade-duration': 0 } },
        before,
      )
    })
    map.on('sourcedata', this.onData)
    map.on('error', this.onError)
    map.on('idle', this.update)
    gates.weather = (i) => this.ready(i) || this.failed.has(i)
  }

  destroy() {
    const { map } = this
    clearTimeout(this.retry)
    clearTimeout(this.late)
    delete gates.weather
    map.off('sourcedata', this.onData)
    map.off('error', this.onError)
    map.off('idle', this.update)
    if (!map.style) return
    for (let i = 0; i < this.count; i++) {
      const id = frameId(i)
      if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(id)) map.removeSource(id)
    }
  }

  show(current: number, playing: boolean) {
    this.current = current
    this.playing = playing
    this.update()
  }

  private onData = (e: MapSourceDataEvent) => {
    if (e.sourceId.startsWith('radar-') && e.isSourceLoaded) this.update()
  }

  private onError = (e: object) => {
    const { sourceId } = e as { sourceId?: string }
    const i = Number(/^radar-(\d+)$/.exec(sourceId ?? '')?.[1] ?? NaN)
    if (Number.isNaN(i) || this.failed.has(i)) return
    this.failed.add(i)
    this.update()
  }

  private ready(i: number): boolean {
    const id = frameId(i)
    return this.asked.has(i) && !this.failed.has(i) && !!this.map.getSource(id) && this.map.isSourceLoaded(id)
  }

  private update = () => {
    const { map, current, count } = this
    if (current < 0 || current >= count || !map.style) return
    if (this.ready(current)) this.shown = current
    else if (this.failed.has(current)) this.shown = -1
    const needed = framesNeeded(current, count, this.playing, this.shown)
    const added: number[] = []
    for (let i = 0; i < count; i++) {
      const id = frameId(i)
      if (!map.getLayer(id)) continue
      const wanted = needed.has(i)
      if ((map.getLayoutProperty(id, 'visibility') !== 'none') !== wanted) {
        map.setLayoutProperty(id, 'visibility', wanted ? 'visible' : 'none')
        if (wanted) added.push(i)
        else {
          this.asked.delete(i)
          this.failed.delete(i)
        }
      }
      const opacity = i === this.shown || (this.shown < 0 && i === current) ? OPACITY : 0
      if (map.getPaintProperty(id, 'raster-opacity') !== opacity) map.setPaintProperty(id, 'raster-opacity', opacity)
    }
    if (added.length > 0)
      map.once('render', () => {
        added.forEach((i) => this.asked.add(i))
        requestAnimationFrame(this.update)
      })
    const broken = this.failed.has(current)
    this.tell(broken)
    if (broken && !this.retry) this.retry = window.setTimeout(this.again, RETRY_MS)
  }

  private tell(broken: boolean) {
    const behind = !broken && this.shown !== this.current
    if (!behind) {
      clearTimeout(this.late)
      this.late = 0
      this.waiting = false
    } else if (!this.waiting && !this.late)
      this.late = window.setTimeout(() => {
        this.late = 0
        this.waiting = this.shown !== this.current && !this.failed.has(this.current)
        this.report({ broken: this.failed.has(this.current), waiting: this.waiting })
      }, WAITING_MS)
    this.report({ broken, waiting: this.waiting })
  }

  private again = () => {
    this.retry = 0
    for (const i of this.failed) if (this.map.getSource(frameId(i))) this.map.refreshTiles(frameId(i))
    this.failed.clear()
    this.update()
  }
}

export function useRadarFrames(map: MapLibre | null, on: boolean, host: string | undefined, frames: Frame[], current: number, playing: boolean): FrameState {
  const [player, setPlayer] = useState<FramePlayer | null>(null)
  const [state, setState] = useState(settled)

  useEffect(() => {
    if (!map || !on || !host || frames.length === 0) return
    const made = new FramePlayer(map, frames, host, (next) => setState((was) => (was.broken === next.broken && was.waiting === next.waiting ? was : next)))
    setPlayer(made)
    return () => {
      made.destroy()
      setPlayer(null)
      setState(settled)
    }
  }, [map, on, host, frames])

  useEffect(() => {
    player?.show(current, playing)
  }, [player, current, playing])

  return state
}
