const KEEP = 24
const SLEW = 0.05
const JUMP_MS = 60_000

export class ServerClock {
  private samples: number[] = []
  private shown: number | undefined
  private shownAt = 0

  observe(serverNow: number | undefined, receivedAt: number) {
    if (serverNow === undefined || !Number.isFinite(serverNow)) return
    this.samples.push(receivedAt - serverNow)
    if (this.samples.length > KEEP) this.samples.shift()
  }

  get offset(): number {
    return this.samples.length ? Math.min(...this.samples) : 0
  }

  now(local = Date.now()): number {
    const wanted = this.offset
    if (this.samples.length === 0) return local
    if (this.shown === undefined || Math.abs(wanted - this.shown) > JUMP_MS) this.shown = wanted
    else {
      const room = Math.max(0, local - this.shownAt) * SLEW
      this.shown += Math.max(-room, Math.min(room, wanted - this.shown))
    }
    this.shownAt = Math.max(this.shownAt, local)
    return local - this.shown
  }
}

export const serverClock = new ServerClock()
