const KEEP = 24
const SLEW = 0.05
const JUMP_MS = 60_000
const STEP_MS = 1500
const LOOSE_MS = 60_000

export class ServerClock {
  private anchored: number | undefined
  private samples: number[] = []
  private shown: number | undefined
  private shownAt = 0
  private looseUntil: number | undefined

  observe(serverNow: number | undefined, receivedAt: number) {
    if (serverNow === undefined || !Number.isFinite(serverNow)) return
    this.looseUntil ??= receivedAt + LOOSE_MS
    this.samples.push(receivedAt - serverNow)
    if (this.samples.length > KEEP) this.samples.shift()
  }

  anchor(serverNow: number, receivedAt: number) {
    if (!Number.isFinite(serverNow)) return
    this.anchored = receivedAt - serverNow
    this.samples = []
    this.looseUntil = receivedAt + LOOSE_MS
  }

  get offset(): number {
    const known = this.anchored === undefined ? this.samples : [this.anchored, ...this.samples]
    return known.length ? Math.min(...known) : 0
  }

  now(local = Date.now()): number {
    if (this.anchored === undefined && this.samples.length === 0) return local
    const wanted = this.offset
    const limit = this.looseUntil !== undefined && local < this.looseUntil ? STEP_MS : JUMP_MS
    if (this.shown === undefined || Math.abs(wanted - this.shown) > limit) this.shown = wanted
    else {
      const room = Math.max(0, local - this.shownAt) * SLEW
      this.shown += Math.max(-room, Math.min(room, wanted - this.shown))
    }
    this.shownAt = Math.max(this.shownAt, local)
    return local - this.shown
  }
}

export const serverClock = new ServerClock()
