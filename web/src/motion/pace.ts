type NextFrame = (run: (now: number) => void) => void

const WATCHED_FRAMES = 6
const SLOW_FRAME_MS = 28
const QUICK_FRAME_MS = 20
const USUAL_FRAME_MS = 1000 / 60
const FRAME_WEIGHT = 0.1
const ASLEEP_MS = 1000
const REST_MS = 700

export class Pace {
  private frameMs = USUAL_FRAME_MS
  private struggling = false
  private pushedAt = -Infinity
  private last = 0
  private toWatch = 0
  private running = false
  private readonly nextFrame: NextFrame

  constructor(nextFrame: NextFrame = (run) => requestAnimationFrame(run)) {
    this.nextFrame = nextFrame
  }

  get rest(): number {
    return this.struggling ? REST_MS : 0
  }

  left(now: number, longest = REST_MS): number {
    return Math.max(0, this.pushedAt + Math.min(this.rest, longest) - now)
  }

  pushed(now: number) {
    this.pushedAt = now
    this.toWatch = WATCHED_FRAMES
    if (this.running) return
    this.running = true
    this.last = now
    this.nextFrame(this.step)
  }

  private step = (now: number) => {
    const gap = Math.max(0, now - this.last)
    this.last = now
    if (gap < ASLEEP_MS) this.frameMs += (gap - this.frameMs) * FRAME_WEIGHT
    this.struggling = this.frameMs > (this.struggling ? QUICK_FRAME_MS : SLOW_FRAME_MS)
    this.running = --this.toWatch > 0
    if (this.running) this.nextFrame(this.step)
  }
}
