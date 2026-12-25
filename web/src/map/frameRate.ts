const PAUSE_MS = 1000
const ENOUGH_FRAMES = 60
const FEWEST_FRAMES = 12
const LONGEST_WATCH_MS = 3000

export class FrameRate {
  private count = 0
  private spent = 0

  clear() {
    this.count = 0
    this.spent = 0
  }

  add(gap: number): number | undefined {
    if (gap >= PAUSE_MS) return undefined
    this.count++
    this.spent += gap
    if (this.count < ENOUGH_FRAMES && (this.count < FEWEST_FRAMES || this.spent < LONGEST_WATCH_MS)) return undefined
    const mean = this.spent / this.count
    this.clear()
    return mean
  }
}
