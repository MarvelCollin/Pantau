const KEEP = 12

export class ServerClock {
  private samples: number[] = []

  observe(serverNow: number | undefined, receivedAt: number) {
    if (serverNow === undefined || !Number.isFinite(serverNow)) return
    this.samples.push(receivedAt - serverNow)
    if (this.samples.length > KEEP) this.samples.shift()
  }

  get offset(): number {
    return this.samples.length ? Math.min(...this.samples) : 0
  }

  now(local = Date.now()): number {
    return local - this.offset
  }
}

export const serverClock = new ServerClock()
