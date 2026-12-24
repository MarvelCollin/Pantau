import type { EaseToOptions, LngLatBoundsLike, Map as MapLibre } from 'maplibre-gl'
import { prefersReducedMotion } from '../lib/motion'
import { turnBetween } from '../motion/tracker'
import type { Address } from './address'
import { fenced, isBehindGlobe, isStrayed, shareShown } from './region'
import { isRevealed, noInsets, openCentre, type Insets } from './viewport'

export type LonLat = [number, number]

export const INDONESIA: [LonLat, LonLat] = [
  [94.6, -11.4],
  [143.5, 6.4],
]

interface Move extends EaseToOptions {
  center?: LonLat
}

interface Goal {
  options: Move
  endsAt: number
}

interface Frame {
  view: View
  refit: (duration: number) => void
  room: string
  onGlobe: boolean
}

const REVEAL_MARGIN = 64
const FOLLOW_RATE = 7
const FOLLOW_ZOOM = 8.5
const RIDE_ZOOM = 10.4
const RIDE_MIN_ZOOM = 6
const RIDE_PITCH = 68
const RIDE_AT = 0.4
const RIDE_ROOM = 0.52
export const MIN_ZOOM = 1.6
export const MAX_ZOOM = 17.5
const RIDE_SIDE = 34
const ORBIT_PITCH = 79
const ORBIT_SKY = 0.12
const ORBIT_SPEED = 5
const ORBIT_MS = 45_000
const ORBIT_TILT_MS = 2400
const ARRIVE_PITCH = 30
const ARRIVE_MS = 1200
const HEIGHTS_WAIT_MS = 5000
const WHEEL_REST_MS = 220
const TAP_MS = 900
const REFIT_MS = 160
const REFIT_GLIDE_MS = 300
const FLAT_ZOOM = 12
const PANEL_SETTLE_MS = 500
const OPENING_MS = 5000

export type View = [lon: number, lat: number, zoom: number]
export type Lean = [bearing: number, pitch: number]
export type Sighting = { at: LonLat; course: number; up: number }

function tiltAt(zoom: number): number {
  return Math.round(Math.max(34, Math.min(62, 34 + (zoom - 3.5) * 7)))
}

function worldMetres(lat: number): number {
  return 40_075_016.686 * Math.cos((lat * Math.PI) / 180)
}

function sameView(a: View, b: View): boolean {
  return Math.abs(a[0] - b[0]) < 0.1 && Math.abs(a[1] - b[1]) < 0.1 && Math.abs(a[2] - b[2]) < 0.02
}

function sameInsets(a: Insets, b: Insets): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left
}

class CameraController {
  private map: MapLibre | null = null
  private insets: Insets = noInsets
  private goal: Goal | null = null
  private subject: LonLat | null = null
  private followFrame = 0
  private sight: (() => Sighting | undefined) | null = null
  private pausedBy: (() => void) | null = null
  private orbitFrame = 0
  private orbitEnded: (() => void) | null = null
  private pointers = new Set<number>()
  private wheelUntil = 0
  private sky = 0
  private staged = false
  private orbitStoppedAt = -Infinity
  private side = RIDE_SIDE
  touched = false
  unused = false
  roams: () => boolean = () => false
  private dragged = false
  heightsReady: () => boolean = () => true
  private frame: Frame | null = null
  private framed = false
  private refit = 0
  private settling = false
  private drawnZoom = Infinity
  private opening: { center: LonLat; until: number } | null = null

  attach(map: MapLibre) {
    this.map = map
    map.setPadding(this.insets)
    map.on('dragstart', this.onDrag)
    map.on('zoomstart', this.onZoom)
    map.on('rotateend', this.onRotated)
    map.on('moveend', this.onMoveEnd)
    map.on('resize', this.onResize)
    map.on('render', this.onDrawn)
    const canvas = map.getCanvasContainer()
    canvas.addEventListener('pointerdown', this.onPress)
    canvas.addEventListener('wheel', this.onWheel, { passive: true })
    canvas.addEventListener('keydown', this.onKey)
    window.addEventListener('pointerdown', this.onFirstUse, true)
    window.addEventListener('keydown', this.onFirstUse, true)
    window.addEventListener('wheel', this.onFirstUse, { capture: true, passive: true })
    window.addEventListener('pointerup', this.onRelease)
    window.addEventListener('pointercancel', this.onRelease)
  }

  detach() {
    this.stopFollowing()
    this.stopOrbit()
    this.map?.off('dragstart', this.onDrag)
    this.map?.off('zoomstart', this.onZoom)
    this.map?.off('rotateend', this.onRotated)
    this.map?.off('moveend', this.onMoveEnd)
    this.map?.off('resize', this.onResize)
    this.map?.off('render', this.onDrawn)
    this.map?.off('render', this.settle)
    this.settling = false
    this.drawnZoom = Infinity
    clearTimeout(this.refit)
    const canvas = this.map?.getCanvasContainer()
    canvas?.removeEventListener('pointerdown', this.onPress)
    canvas?.removeEventListener('wheel', this.onWheel)
    canvas?.removeEventListener('keydown', this.onKey)
    window.removeEventListener('pointerdown', this.onFirstUse, true)
    window.removeEventListener('keydown', this.onFirstUse, true)
    window.removeEventListener('wheel', this.onFirstUse, true)
    window.removeEventListener('pointerup', this.onRelease)
    window.removeEventListener('pointercancel', this.onRelease)
    this.pointers.clear()
    this.map = null
    this.goal = null
  }

  private onFirstUse = () => {
    this.opening = null
  }

  private onPress = (event: PointerEvent) => {
    this.pointers.add(event.pointerId)
    this.stopOrbit()
  }

  private onRelease = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId)
  }

  private onWheel = () => {
    this.wheelUntil = performance.now() + WHEEL_REST_MS
    this.stopOrbit()
  }

  private onKey = (event: KeyboardEvent) => {
    if (!event.key.startsWith('Arrow') || event.altKey || event.ctrlKey || event.metaKey) return
    this.stopOrbit()
    if (!event.shiftKey) this.onDrag({})
  }

  private onZoom = (event: { originalEvent?: Event }) => {
    if (!event.originalEvent) return
    this.opening = null
    this.touched = true
    this.unused = false
    this.framed = false
  }

  private onRotated = (event: { originalEvent?: Event }) => {
    if (event.originalEvent) this.keepAngle(this.map?.getBearing() ?? 0)
  }

  private keepAngle(bearing: number) {
    const target = this.sight?.()
    if (target) this.side = bearing - target.course
  }

  private get held(): boolean {
    return this.pointers.size > 0 || performance.now() < this.wheelUntil
  }

  private get padding(): Insets {
    return { ...this.insets, top: this.insets.top + this.sky }
  }

  private onDrag = (event: { originalEvent?: Event }) => {
    this.opening = null
    this.touched = true
    this.unused = false
    this.dragged = true
    this.framed = false
    this.goal = null
    this.subject = null
    const touches = (event.originalEvent as TouchEvent | undefined)?.touches
    if (touches && touches.length > 1) return
    this.pausedBy?.()
  }

  private onResize = () => {
    clearTimeout(this.refit)
    this.refit = window.setTimeout(() => {
      const { subject } = this
      if (this.framed) this.frame?.refit(REFIT_GLIDE_MS)
      this.subject = subject
    }, REFIT_MS)
  }

  private onDrawn = () => {
    this.drawnZoom = this.map?.getZoom() ?? Infinity
  }

  private settle = () => {
    const map = this.map
    if (!map) return
    const waiting = this.framed && !!this.frame && !this.frame.onGlobe
    if (waiting && (map.isMoving() || !this.onGlobe)) return
    map.off('render', this.settle)
    this.settling = false
    if (waiting) this.frame?.refit(REFIT_GLIDE_MS)
  }

  private settleOnGlobe() {
    if (this.settling) return
    this.settling = true
    this.map?.on('render', this.settle)
  }

  private onMoveEnd = () => {
    if (this.goal && performance.now() >= this.goal.endsAt - 30) this.goal = null
    const map = this.map
    if (!map || !this.dragged || this.pointers.size > 0 || map.isMoving()) return
    this.dragged = false
    if (this.followFrame || this.orbitFrame || this.goal) return
    const { lng, lat } = map.getCenter()
    const back = fenced([lng, lat], map.getZoom(), this.roams())
    if (back) this.run({ center: back }, 600)
  }

  get strayed(): boolean {
    const centre = this.map?.getCenter()
    return !!centre && isStrayed([centre.lng, centre.lat])
  }

  private size() {
    const canvas = this.map!.getCanvas()
    return { width: canvas.clientWidth, height: canvas.clientHeight }
  }

  private pending(): Move {
    return this.goal && performance.now() < this.goal.endsAt ? this.goal.options : {}
  }

  private ease(options: Move, duration: number) {
    if (!this.map) return
    const ms = prefersReducedMotion() ? 0 : duration
    this.goal = { options, endsAt: performance.now() + (ms || PANEL_SETTLE_MS) }
    this.map.easeTo({ ...options, padding: this.padding, duration: ms, easing: (t) => 1 - (1 - t) ** 3 })
  }

  private run(options: Move, duration: number, sky = this.sky) {
    this.stopOrbit()
    this.framed = false
    this.opening = null
    this.sky = sky
    this.ease({ ...this.pending(), ...options }, duration)
  }

  hold(center: LonLat) {
    this.opening = { center, until: performance.now() + OPENING_MS }
  }

  setInsets(next: Insets, glide = false) {
    if (sameInsets(next, this.insets)) return
    const relaid = next.left !== this.insets.left
    this.insets = next
    const map = this.map
    if (!map) return
    if (this.opening && performance.now() < this.opening.until) {
      map.jumpTo({ center: this.opening.center, padding: this.padding })
      if (this.subject) this.reveal(this.subject)
      return
    }
    const left = this.goal ? this.goal.endsAt - performance.now() : 0
    if (this.framed && !this.subject) {
      this.frame?.refit(Math.max(left, REFIT_GLIDE_MS))
      return
    }
    if (this.goal && left > 40) {
      this.ease(this.goal.options, left)
      return
    }
    if (this.followFrame || this.orbitFrame) {
      map.setPadding(this.padding)
      return
    }
    if (relaid) {
      map.setPadding(this.padding)
      if (this.subject) this.reveal(this.subject)
      return
    }
    if (glide && !this.subject) {
      this.run({ center: [map.getCenter().lng, map.getCenter().lat] }, 320)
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
    const centre = openCentre(this.size(), this.padding)
    map.jumpTo({ center: map.unproject([centre.x, centre.y]), padding: this.padding })
    if (this.subject) this.reveal(this.subject)
  }

  go(target: LonLat, zoom?: number, extra: Pick<EaseToOptions, 'pitch' | 'bearing'> = {}) {
    const map = this.map
    if (!map) return
    this.unused = false
    this.subject = target
    const from = map.project(target)
    const { width, height } = this.size()
    const screens = Math.hypot(from.x - width / 2, from.y - height / 2) / Math.max(width, height)
    const steps = Math.abs((zoom ?? map.getZoom()) - map.getZoom())
    const flat = this.staged ? { pitch: 0, bearing: 0 } : {}
    this.staged = false
    this.run({ center: target, ...(zoom === undefined ? {} : { zoom }), ...flat, ...extra }, Math.min(1600, 500 + screens * 300 + steps * 130), 0)
  }

  reveal(target: LonLat) {
    const map = this.map
    if (!map) return
    this.subject = target
    if (this.shows(target)) return
    this.run({ center: target }, 520)
  }

  get countryShare(): number {
    return shareShown((at) => this.shows(at, 0))
  }

  shows(target: LonLat, margin = REVEAL_MARGIN): boolean {
    const map = this.map
    if (!map) return false
    const { lng, lat } = map.getCenter()
    if (isBehindGlobe([lng, lat], target, map.getZoom(), this.distance)) return false
    return isRevealed(map.project(target), this.size(), this.insets, margin)
  }

  get stand(): LonLat | null {
    return this.subject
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
    if (!this.staged) return
    this.staged = false
    this.run({ pitch: 0, bearing: 0 }, 700, 0)
  }

  get view(): View | undefined {
    const map = this.map
    if (!map) return undefined
    if (this.unused && this.frame) return this.frame.view
    const { center, zoom } = this.pending()
    const { lng, lat } = map.getCenter()
    return [...(center ?? ([lng, lat] satisfies LonLat)), zoom ?? map.getZoom()]
  }

  get address(): Address | undefined {
    const { map, view } = this
    if (!map || !view) return undefined
    const [lon, lat, zoom] = view
    const flat = this.unused && !!this.frame
    const { bearing = map.getBearing(), pitch = map.getPitch() } = this.pending()
    return { center: [lon, lat], zoom, bearing: flat ? 0 : bearing, pitch: flat ? 0 : pitch }
  }

  get lean(): Lean | undefined {
    const { address } = this
    if (!address || this.staged) return undefined
    const { bearing, pitch } = address
    return pitch < 1 && Math.abs(bearing) < 1 ? undefined : [bearing, pitch]
  }

  visit({ center, zoom, bearing, pitch }: Address) {
    if (!this.map) return
    this.pausedBy?.()
    this.freeZoom()
    this.unused = false
    this.subject = null
    this.staged = false
    this.run({ center, zoom, bearing, pitch }, Math.min(1400, 600 + Math.abs(this.map.getZoom() - zoom) * 130), 0)
  }

  back(view: View, lean?: Lean) {
    const map = this.map
    if (!map) return
    if (lean) {
      const [lon, lat, zoom] = view
      this.visit({ center: [lon, lat], zoom, bearing: lean[0], pitch: lean[1] })
      return
    }
    this.unused = false
    const [lon, lat, zoom] = view
    this.subject = null
    this.staged = false
    const here = map.project([lon, lat])
    const centre = openCentre(this.size(), this.insets)
    const steps = Math.abs(map.getZoom() - zoom)
    const glide = Math.min(1400, 600 + steps * 130)
    if (this.frame && sameView(view, this.frame.view)) {
      if (this.frame.room !== this.roomKey || !this.frame.onGlobe) return this.frame.refit(glide)
      const [x, y, z] = this.frame.view
      this.run({ center: [x, y], zoom: z, pitch: 0, bearing: 0 }, glide, 0)
      this.framed = true
      return
    }
    if (steps < 0.05 && map.getPitch() < 1 && Math.hypot(here.x - centre.x, here.y - centre.y) < 12) return
    this.run({ center: [lon, lat], zoom, pitch: 0, bearing: 0 }, glide, 0)
  }

  private get onGlobe(): boolean {
    return !!this.map?.style?.stylesheet && this.drawnZoom < FLAT_ZOOM && this.map.getZoom() < FLAT_ZOOM
  }

  private get roomKey(): string {
    const { width, height } = this.size()
    const { top, right, bottom, left } = this.insets
    return [width, height, top, right, bottom, left].join()
  }

  fit(bounds: LngLatBoundsLike, duration = 900, margin = 12, maxZoom = 24) {
    const map = this.map
    if (!map) return
    const now = map.getPadding()
    const across = margin + (this.insets.left + this.insets.right - (now.left ?? 0) - (now.right ?? 0)) / 2
    const down = margin + (this.insets.top + this.insets.bottom - (now.top ?? 0) - (now.bottom ?? 0)) / 2
    const { onGlobe } = this
    const fitted = map.cameraForBounds(bounds, { padding: { left: across, right: across, top: down, bottom: down } })
    if (!fitted) return
    this.unused = false
    this.subject = null
    this.staged = false
    const { lng, lat } = fitted.center as { lng: number; lat: number }
    const zoom = Math.min(fitted.zoom ?? 0, maxZoom)
    this.run({ center: [lng, lat], zoom, bearing: 0, pitch: 0 }, duration, 0)
    this.frame = { view: [lng, lat, zoom], room: this.roomKey, onGlobe, refit: (ms) => this.fit(bounds, ms, margin, maxZoom) }
    this.framed = true
    if (!onGlobe) this.settleOnGlobe()
  }

  stepBack(steps: number) {
    this.framed = false
    this.map?.jumpTo({ zoom: this.map.getZoom() - steps })
  }

  straighten() {
    this.keepAngle(0)
    this.run({ bearing: 0 }, 500)
  }

  zoomBy(step: number) {
    const map = this.map
    if (!map) return
    this.touched = true
    this.unused = false
    this.run({ zoom: (this.pending().zoom ?? map.getZoom()) + step }, 260)
  }

  tilt(on: boolean) {
    const map = this.map
    if (!map) return
    const aimed = this.pending().pitch
    if (aimed !== undefined && aimed > 12 === on) return
    if (on && this.sight) {
      this.ride()
      return
    }
    this.staged = false
    const home = this.unused ? this.frame?.view : undefined
    this.unused = false
    const place: Move = home ? { center: [home[0], home[1]], zoom: home[2] } : {}
    this.run({ ...place, ...(on ? { pitch: tiltAt(home?.[2] ?? map.getZoom()) } : { pitch: 0, bearing: 0 }) }, 700, 0)
  }

  private get room(): number {
    return Math.max(120, this.size().height - this.insets.top - this.insets.bottom)
  }

  private get distance(): number {
    const fov = ((this.map?.getVerticalFieldOfView() ?? 36.87) * Math.PI) / 360
    return this.size().height / 2 / Math.tan(fov)
  }

  private rideLimit({ at, up }: Sighting, pitch: number): number {
    if (up < 50) return MAX_ZOOM
    const lean = (pitch * Math.PI) / 180
    const rise = this.room * RIDE_ROOM
    const pixels = rise / (Math.sin(lean) + (rise * Math.cos(lean)) / this.distance)
    return Math.min(MAX_ZOOM, Math.log2((pixels * worldMetres(at[1])) / (512 * up)))
  }

  private rideSky({ at, up }: Sighting, zoom: number, pitch: number): number {
    const lean = (pitch * Math.PI) / 180
    const pixels = (up * 512 * 2 ** zoom) / worldMetres(at[1])
    const rise = (pixels * Math.sin(lean)) / Math.max(0.2, 1 - (pixels * Math.cos(lean)) / this.distance)
    return Math.max(0, Math.min(this.room * 0.9, 2 * rise + (2 * RIDE_AT - 1) * this.room))
  }

  private ride() {
    const target = this.sight?.()
    const map = this.map
    if (!target || !map) return
    this.subject = target.at
    this.side = RIDE_SIDE
    const zoom = Math.min(Math.max(RIDE_ZOOM, map.getZoom()), this.rideLimit(target, RIDE_PITCH))
    this.run({ center: target.at, zoom, pitch: RIDE_PITCH, bearing: target.course + this.side }, 2600, this.rideSky(target, zoom, RIDE_PITCH))
    this.staged = true
  }

  orbit(target: LonLat, zoom: number, { onTilt, onEnd }: { onTilt: () => void; onEnd: () => void }) {
    const map = this.map
    if (!map) return
    this.unused = false
    const calm = prefersReducedMotion()
    this.subject = target
    this.run({ center: target, zoom, pitch: ARRIVE_PITCH }, ARRIVE_MS, this.size().height * ORBIT_SKY)
    this.staged = true
    this.orbitEnded = onEnd
    const arrivedAt = performance.now() + (calm ? 0 : ARRIVE_MS)
    let startsAt = Infinity
    let last = 0
    const frame = (now: number) => {
      if (now > startsAt + ORBIT_MS) {
        this.stopOrbit()
        return
      }
      this.orbitFrame = requestAnimationFrame(frame)
      if (startsAt === Infinity) {
        if (now < arrivedAt || (!this.heightsReady() && now < arrivedAt + HEIGHTS_WAIT_MS)) return
        this.ease({ center: target, zoom, pitch: ORBIT_PITCH, bearing: map.getBearing() + 25 }, ORBIT_TILT_MS)
        onTilt()
        startsAt = last = now + ORBIT_TILT_MS
        if (!calm) return
        cancelAnimationFrame(this.orbitFrame)
        this.orbitFrame = 0
        return
      }
      if (now < startsAt || document.visibilityState !== 'visible') return
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000)
      last = now
      map.jumpTo({ bearing: map.getBearing() + dt * ORBIT_SPEED })
    }
    this.orbitFrame = requestAnimationFrame(frame)
  }

  get onStage(): boolean {
    return this.staged
  }

  get justStopped(): boolean {
    return performance.now() - this.orbitStoppedAt < TAP_MS
  }

  stopOrbit() {
    if (this.orbitFrame) this.orbitStoppedAt = performance.now()
    cancelAnimationFrame(this.orbitFrame)
    this.orbitFrame = 0
    const ended = this.orbitEnded
    this.orbitEnded = null
    ended?.()
  }

  follow(read: () => Sighting | undefined, chase: () => boolean, onDrag: () => void) {
    this.stopFollowing()
    const map = this.map
    if (!map) return
    this.framed = false
    this.opening = null
    this.pausedBy = onDrag
    this.sight = read
    map.scrollZoom.enable({ around: 'center' })
    map.touchZoomRotate.enable({ around: 'center' })
    const first = read()
    if (chase()) this.ride()
    else if (first && map.getZoom() < FOLLOW_ZOOM - 1) this.go(first.at, FOLLOW_ZOOM)
    let last = performance.now()
    const frame = (now: number) => {
      this.followFrame = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (document.visibilityState !== 'visible' || this.held || map.isZooming() || map.isRotating()) return
      if (this.goal && performance.now() < this.goal.endsAt) return
      const target = read()
      if (!target) return
      this.subject = target.at
      const riding = chase()
      const share = prefersReducedMotion() ? 1 : Math.min(1, dt * FOLLOW_RATE)
      let slide = 0
      if (riding) {
        const limit = this.rideLimit(target, map.getPitch())
        if (Math.abs(map.getMaxZoom() - limit) > 0.02) map.setMaxZoom(Math.max(limit, 3))
        const lowest = Math.min(RIDE_MIN_ZOOM, map.getMaxZoom())
        if (map.getMinZoom() !== lowest) map.setMinZoom(lowest)
        slide = this.rideSky(target, map.getZoom(), map.getPitch()) - this.sky
        this.sky += Math.abs(slide) < 0.5 ? slide : slide * share
      } else this.freeZoom()
      const centre = openCentre(this.size(), this.padding)
      const c = map.getCenter()
      const across = turnBetween(c.lng, target.at[0])
      const here = map.project([c.lng + across, target.at[1]])
      const gap = Math.hypot(here.x - centre.x, here.y - centre.y)
      const turn = riding ? turnBetween(map.getBearing(), target.course + this.side) : 0
      if (gap < 0.12 && Math.abs(turn) < 0.1 && Math.abs(slide) < 0.5) return
      map.jumpTo({
        center: [c.lng + across * share, c.lat + (target.at[1] - c.lat) * share],
        bearing: map.getBearing() + turn * share * 0.35,
        ...(slide === 0 ? {} : { padding: this.padding }),
      })
    }
    this.followFrame = requestAnimationFrame(frame)
  }

  private freeZoom() {
    const map = this.map
    if (!map) return
    if (map.getMinZoom() !== MIN_ZOOM) map.setMinZoom(MIN_ZOOM)
    if (map.getMaxZoom() !== MAX_ZOOM) map.setMaxZoom(MAX_ZOOM)
  }

  stopFollowing() {
    if (this.followFrame) cancelAnimationFrame(this.followFrame)
    this.followFrame = 0
    this.pausedBy = null
    this.sight = null
    this.freeZoom()
    this.map?.scrollZoom.enable()
    this.map?.touchZoomRotate.enable()
  }

  get gliding(): boolean {
    return this.followFrame !== 0 || this.orbitFrame !== 0
  }
}

export const camera = new CameraController()
