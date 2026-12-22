export interface Region {
  name: string
  lat: number
  lon: number
}

export const REGIONS: Region[] = [
  { name: 'Java', lat: -8.75, lon: 112.5 },
  { name: 'Sunda Strait', lat: -8.75, lon: 105.5 },
  { name: 'Natuna Sea', lat: 3.75, lon: 105.5 },
  { name: 'Central Sumatra', lat: -2.5, lon: 102 },
  { name: 'Karimata Strait', lat: -2.5, lon: 109 },
  { name: 'East Kalimantan', lat: -2.5, lon: 116 },
  { name: 'Lesser Sunda Islands', lat: -8.75, lon: 119.5 },
  { name: 'North Sumatra', lat: 3.75, lon: 98.5 },
  { name: 'Sulawesi', lat: -2.5, lon: 123 },
  { name: 'North Kalimantan', lat: 3.75, lon: 119.5 },
  { name: 'Sarawak', lat: 3.75, lon: 112.5 },
  { name: 'North Sulawesi', lat: 3.75, lon: 126.5 },
  { name: 'Timor', lat: -8.75, lon: 126.5 },
  { name: 'Maluku', lat: -2.5, lon: 130 },
  { name: 'Papua', lat: -2.5, lon: 137 },
  { name: 'South Papua', lat: -8.75, lon: 140.5 },
  { name: 'Arafura Sea', lat: -8.75, lon: 133.5 },
  { name: 'North of Papua', lat: 3.75, lon: 133.5 },
  { name: 'North-east of Papua', lat: 3.75, lon: 140.5 },
  { name: 'West of Sumatra', lat: -2.5, lon: 95 },
  { name: 'Indian Ocean, south-west', lat: -8.75, lon: 98.5 },
]

export interface RegionCopy<T> {
  items: T[]
  fetchedAt: number
}

interface RegionState<T> {
  copy?: RegionCopy<T>
  triedAt: number
  failed: boolean
  pending: boolean
}

export const REGION_MAX_AGE_MS = 180_000
const OVERDUE_MS = 100_000
const FAILED_REST_MS = 20_000
const FRESH_MS = 25_000

export class RegionRotation<T> {
  private readonly states = new Map<string, RegionState<T>>()

  constructor(
    private readonly regions: Region[],
    private readonly perRefresh: number,
  ) {
    for (const r of regions) this.states.set(r.name, { triedAt: 0, failed: false, pending: false })
  }

  private state(name: string): RegionState<T> {
    const state = this.states.get(name)
    if (!state) throw new Error(`unknown region ${name}`)
    return state
  }

  private urgency(state: RegionState<T>, now: number): number {
    return (now - state.triedAt) * (1 + (state.copy?.items.length ?? 0))
  }

  take(now: number): Region[] {
    const free = this.regions
      .map((region) => ({ region, state: this.state(region.name) }))
      .filter(({ state }) => !state.pending && now - state.triedAt >= (state.failed ? FAILED_REST_MS : FRESH_MS))
      .sort((a, b) => this.urgency(b.state, now) - this.urgency(a.state, now))
    const taken = free.filter(({ state }, i) => i < this.perRefresh || now - state.triedAt > OVERDUE_MS)
    for (const { state } of taken) state.pending = true
    return taken.map(({ region }) => region)
  }

  succeed(name: string, copy: RegionCopy<T>, now: number) {
    this.states.set(name, { copy, triedAt: now, failed: false, pending: false })
  }

  fail(name: string, now: number) {
    this.states.set(name, { copy: this.state(name).copy, triedAt: now, failed: true, pending: false })
  }

  usable(now: number): RegionCopy<T>[] {
    return [...this.states.values()].flatMap(({ copy }) => (copy && now - copy.fetchedAt <= REGION_MAX_AGE_MS ? [copy] : []))
  }

  missing(now: number): string[] {
    return this.regions
      .filter(({ name }) => {
        const { copy, failed } = this.state(name)
        return failed || !copy || now - copy.fetchedAt > REGION_MAX_AGE_MS
      })
      .map(({ name }) => name)
  }
}
