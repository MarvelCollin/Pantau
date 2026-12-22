import type { EaseToOptions, LngLatBoundsLike, Map as MapLibre } from 'maplibre-gl'
import { prefersReducedMotion } from '../lib/motion'
import { isRevealed, noInsets, openCentre, type Insets } from './viewport'

export type LonLat = [number, number]

export const INDONESIA: [LonLat, LonLat] = [
  [94.6, -11.4],
  [141.4, 6.4],
]

interface Goal {
  options: EaseToOptions
  endsAt: number
}

const REVEAL_MARGIN = 64
const FOLLOW_RATE = 7
const TILT = 58
const CHASE_ZOOM = 9.5
const ORBIT_SPEED = 5
const ORBIT_MS = 45_000

function sameInsets(a: Insets, b: Insets): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left
}

class CameraController {
  private map: MapLibre | null = null
  private insets: Insets = noInsets
  private goal: Goal | null = null
  private subject: LonLat | null = null
  private followFrame = 0
  private pausedBy: (() => void) | null = null
  private orbitFrame = 0

  attach(map: MapLibre) {
    this.map = map
    map.setPadding(this.insets)
    map.on('dragstart', this.onDrag)
    map.on('moveend', this.onMoveEnd)
  }

  detach() {
    this.stopFollowing()
    this.stopOrbit()
    this.map?.off('dragstart', this.onDrag)
    this.map?.off('moveend', this.onMoveEnd)
    this.map = null
    this.goal = null
  }

  private onDrag = (event: { originalEvent?: Event }) => {
    this.goal = null
    this.subject = null
    const touches = (event.originalEvent as TouchEvent | undefined)?.touches
    if (touches && touches.length > 1) return
    this.pausedBy?.()
  }

  private onMoveEnd = () => {
    if (this.goal && performance.now() >= this.goal.endsAt - 30) this.goal = null
  }

  private size() {
    const canvas = this.map!.getCanvas()
    return { width: canvas.clientWidth, height: canvas.clientHeight }
  }

  private run(options: EaseToOptions, duration: number) {
    if (!this.map) return
    const ms = prefersReducedMotion() ? 0 : duration
    this.stopOrbit()
    this.goal = { options, endsAt: performance.now() + ms }
    this.map.easeTo({ ...options, padding: this.insets, duration: ms, easing: (t) => 1 - (1 - t) ** 3 })
  }

  setInsets(next: Insets, glide = false) {
    if (sameInsets(next, this.insets)) return
    this.insets = next
    const map = this.map
    if (!map) return
    if (this.followFrame) {
      map.setPadding(next)
      return
    }
    const left = this.goal ? this.goal.endsAt - performance.now() : 0
    if (this.goal && left > 40) {
      this.run(this.goal.options, left)
      return
    }
    if (glide && !this.subject) {
      this.run({ center: map.getCenter() }, 320)
      return
    }
    if (map.isMoving()) {
      map.once('moveend', () => this.adopt())
      return
    }
    this.adopt()
  }

  private adopt() {
    const map = this.map
    if (!map) return
    const centre = openCentre(this.size(), this.insets)
    map.jumpTo({ center: map.unproject([centre.x, centre.y]), padding: this.insets })
    if (this.subject) this.reveal(this.subject)
  }

  go(target: LonLat, zoom?: number, extra: Pick<EaseToOptions, 'pitch' | 'bearing'> = {}) {
    const map = this.map
    if (!map) return
    this.subject = target
    const from = map.project(target)
    const { width, height } = this.size()
    const screens = Math.hypot(from.x - width / 2, from.y - height / 2) / Math.max(width, height)
    const steps = Math.abs((zoom ?? map.getZoom()) - map.getZoom())
    this.run({ center: target, ...(zoom === undefined ? {} : { zoom }), ...extra }, Math.min(1600, 500 + screens * 300 + steps * 130))
  }

  reveal(target: LonLat) {
    const map = this.map
    if (!map) return
    this.subject = target
    if (isRevealed(map.project(target), this.size(), this.insets, REVEAL_MARGIN)) return
    this.run({ center: target }, 520)
  }

  shows(target: LonLat): boolean {
    const map = this.map
    return !!map && isRevealed(map.project(target), this.size(), this.insets, REVEAL_MARGIN)
  }

  get currentInsets(): Insets {
    return this.insets
  }

  get canvasMap(): MapLibre | null {
    return this.map
  }

  get zoom(): number {
    return this.map?.getZoom() ?? 0
  }

  track(target: LonLat) {
    if (this.subject) this.subject = target
  }

  release() {
    this.subject = null
  }

  fit(bounds: LngLatBoundsLike, duration = 900, margin = 20) {
    const map = this.map
    if (!map) return
    const fitted = map.cameraForBounds(bounds, { padding: margin })
    if (!fitted) return
    this.subject = null
    this.run({ center: fitted.center, zoom: fitted.zoom, bearing: 0, pitch: 0 }, duration)
  }

  straighten() {
    this.stopOrbit()
    this.run({ bearing: 0, pitch: 0 }, 500)
  }

  zoomBy(step: number) {
    const map = this.map
    if (!map) return
    this.run({ zoom: map.getZoom() + step }, 260)
  }

  tilt(on: boolean) {
    const aimed = this.goal?.options.pitch
    if (aimed !== undefined && aimed > 12 === on) return
    this.stopOrbit()
    this.run(on ? { pitch: TILT } : { pitch: 0, bearing: 0 }, 700)
  }

  orbit(target: LonLat, zoom: number) {
    const map = this.map
    if (!map) return
    this.go(target, zoom, { pitch: 64, bearing: map.getBearing() + 25 })
    if (prefersReducedMotion()) return
    const startsAt = performance.now() + 2200
    let last = startsAt
    const frame = (now: number) => {
      if (now > startsAt + ORBIT_MS) return
      this.orbitFrame = requestAnimationFrame(frame)
      if (now < startsAt || document.visibilityState !== 'visible') return
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000)
      last = now
      map.jumpTo({ bearing: map.getBearing() + dt * ORBIT_SPEED })
    }
    this.orbitFrame = requestAnimationFrame(frame)
    const stop = () => {
      this.stopOrbit()
      for (const name of ['mousedown', 'touchstart', 'wheel'] as const) map.off(name, stop)
    }
    for (const name of ['mousedown', 'touchstart', 'wheel'] as const) map.on(name, stop)
  }

  private stopOrbit() {
    cancelAnimationFrame(this.orbitFrame)
    this.orbitFrame = 0
  }

  follow(read: () => { at: LonLat; course: number } | undefined, chase: () => boolean, onDrag: () => void) {
    this.stopFollowing()
    const map = this.map
    if (!map) return
    this.pausedBy = onDrag
    map.scrollZoom.enable({ around: 'center' })
    map.touchZoomRotate.enable({ around: 'center' })
    if (map.getZoom() < CHASE_ZOOM - 2) {
      const first = read()
      if (first) this.go(first.at, CHASE_ZOOM - 1)
    }
    let last = performance.now()
    const frame = (now: number) => {
      this.followFrame = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (document.visibilityState !== 'visible' || map.isZooming() || map.isRotating()) return
      if (this.goal && performance.now() < this.goal.endsAt) return
      const target = read()
      if (!target) return
      this.subject = target.at
      const centre = openCentre(this.size(), this.insets)
      const here = map.project(target.at)
      const gap = Math.hypot(here.x - centre.x, here.y - centre.y)
      const turn = chase() ? ((((target.course - map.getBearing()) % 360) + 540) % 360) - 180 : 0
      if (gap < 0.12 && Math.abs(turn) < 0.1) return
      const share = prefersReducedMotion() ? 1 : Math.min(1, dt * FOLLOW_RATE)
      const c = map.getCenter()
      map.jumpTo({
        center: [c.lng + (target.at[0] - c.lng) * share, c.lat + (target.at[1] - c.lat) * share],
        bearing: map.getBearing() + turn * share * 0.35,
      })
    }
    this.followFrame = requestAnimationFrame(frame)
  }

  stopFollowing() {
    if (this.followFrame) cancelAnimationFrame(this.followFrame)
    this.followFrame = 0
    this.pausedBy = null
    this.map?.scrollZoom.enable()
    this.map?.touchZoomRotate.enable()
  }

  get following(): boolean {
    return this.followFrame !== 0
  }
}

export const camera = new CameraController()
