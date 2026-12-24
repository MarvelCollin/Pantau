const WATCHED_FRAMES = 6
const CHEAP_MS = 24
const REST_PER_COST = 4
const LONGEST_REST_MS = 700
const NEWEST_WEIGHT = 0.4

export class Pace {
  private cost = 0
  private pushedAt = -Infinity
  private gaps: number[] = []
  private last = 0
  private watching = false

  get rest(): number {
    return this.cost > CHEAP_MS ? Math.min(LONGEST_REST_MS, this.cost * REST_PER_COST) : 0
  }

  left(now: number, longest = LONGEST_REST_MS): number {
    return Math.max(0, this.pushedAt + Math.min(this.rest, longest) - now)
  }

  pushed(now: number) {
    this.settle()
    this.pushedAt = now
    this.last = now
    this.watching = true
  }

  frame(now: number): boolean {
    if (!this.watching) return false
    this.gaps.push(now - this.last)
    this.last = now
    if (this.gaps.length >= WATCHED_FRAMES) this.settle()
    return this.watching
  }

  private settle() {
    if (this.gaps.length > 1) {
      const usual = Math.min(...this.gaps)
      const extra = this.gaps.reduce((sum, gap) => sum + gap - usual, 0)
      this.cost += (extra - this.cost) * NEWEST_WEIGHT
    }
    this.gaps = []
    this.watching = false
  }
}

export function watch(pace: Pace) {
  const step = () => {
    if (pace.frame(performance.now())) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
