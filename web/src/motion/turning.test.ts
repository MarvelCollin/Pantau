import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Tracker, type Fix } from './tracker.ts'

const RAD = Math.PI / 180
const KNOT = 0.514444
const M_PER_DEG = 111_320
const STEP_MS = 100

type Phase = [seconds: number, turn: number, knotsAtEnd: number, ground?: 'ground']

interface Spot {
  lon: number
  lat: number
  course: number
  knots: number
  grounded: boolean
}

function fly(startKnots: number, phases: Phase[]): Spot[] {
  const path: Spot[] = []
  let [lon, lat, course, knots] = [106.6, -6.1, 90, startKnots]
  for (const [seconds, turn, end, ground] of phases) {
    const steps = (seconds * 1000) / STEP_MS
    const start = knots
    for (let i = 0; i < steps; i++) {
      knots = start + ((end - start) * i) / steps
      course = (course + (turn * STEP_MS) / 1000 + 360) % 360
      const metres = (knots * KNOT * STEP_MS) / 1000
      lat += (metres * Math.cos(course * RAD)) / M_PER_DEG
      lon += (metres * Math.sin(course * RAD)) / (M_PER_DEG * Math.cos(lat * RAD))
      path.push({ lon, lat, course, knots, grounded: ground !== undefined })
    }
  }
  return path
}

function watch(path: Spot[], everyS: number, ageS: number) {
  const tracker = new Tracker({ coastMs: 90_000, easeMs: 30_000, snapM: 2500, arcMs: 20_000 })
  const seen = { error: 0, mean: 0, knots: 0, backM: 0, stillS: 0 }
  let last: { lon: number; lat: number } | undefined
  let count = 0
  path.forEach((truth, i) => {
    const now = i * STEP_MS
    if (now % (everyS * 1000) === 0 && i >= ageS * 10) {
      const heard = path[i - ageS * 10]
      const fix: Fix = { id: 'a', lon: heard.lon, lat: heard.lat, at: now - ageS * 1000, speed: heard.knots * KNOT, course: heard.course, moving: heard.knots > (heard.grounded ? 3 : 0), grounded: heard.grounded }
      tracker.update([fix], now)
    }
    const pose = tracker.pose('a', now)
    if (!pose) return
    const east = M_PER_DEG * Math.cos(truth.lat * RAD)
    const error = Math.hypot((pose.lon - truth.lon) * east, (pose.lat - truth.lat) * M_PER_DEG)
    seen.error = Math.max(seen.error, error)
    seen.mean += error
    count++
    if (last) {
      const x = (pose.lon - last.lon) * east
      const y = (pose.lat - last.lat) * M_PER_DEG
      const metres = Math.hypot(x, y)
      const ahead = x * Math.sin(pose.course * RAD) + y * Math.cos(pose.course * RAD)
      seen.knots = Math.max(seen.knots, (metres * 1000) / STEP_MS / KNOT)
      if (ahead < 0) seen.backM -= ahead
      if (metres < 0.05 && truth.knots > 5) seen.stillS += STEP_MS / 1000
    }
    last = pose
  })
  seen.mean /= count
  return seen
}

const HALF_TURN: Phase[] = [[70, 0, 190], [60, 3, 190], [70, 0, 190]]
const HOLDING: Phase[] = Array.from({ length: 8 }, (_, i): Phase => [60, i % 2 ? 3 : 0, 210])
const LANDING: Phase[] = [[90, 0, 135], [30, 0, 15, 'ground'], [120, 0, 15, 'ground']]
const TAKE_OFF: Phase[] = [[40, 0, 0, 'ground'], [35, 0, 160, 'ground'], [60, 0, 240], [60, 0, 280]]

for (const [every, age] of [[5, 2], [20, 3], [20, 10], [45, 10]])
  test(`straight flight stays exact, feed ${every} s, ${age} s old`, () => {
    const seen = watch(fly(450, [[180, 0, 450]]), every, age)
    assert.ok(seen.error < 0.5, `${seen.error} m`)
    assert.ok(Math.abs(seen.knots - 450) < 0.5, `${seen.knots} kt`)
  })

const cases: [string, number, Phase[], number, number, { mean: number; knots: number }][] = [
  ['half turn at 3 degrees per second', 190, HALF_TURN, 5, 2, { mean: 10, knots: 260 }],
  ['half turn at 3 degrees per second', 190, HALF_TURN, 20, 3, { mean: 50, knots: 300 }],
  ['half turn at 3 degrees per second', 190, HALF_TURN, 20, 10, { mean: 450, knots: 750 }],
  ['holding pattern', 210, HOLDING, 5, 2, { mean: 10, knots: 290 }],
  ['holding pattern', 210, HOLDING, 20, 3, { mean: 300, knots: 520 }],
  ['holding pattern', 210, HOLDING, 20, 10, { mean: 350, knots: 500 }],
]
for (const [name, knots, phases, every, age, limit] of cases)
  test(`${name} has no lurch and no backwards flight, feed ${every} s, ${age} s old`, () => {
    const seen = watch(fly(knots, phases), every, age)
    assert.ok(seen.mean < limit.mean, `mean error ${Math.round(seen.mean)} m`)
    assert.ok(seen.knots < limit.knots, `${Math.round(seen.knots)} kt`)
    assert.ok(seen.backM < 1, `${Math.round(seen.backM)} m backwards`)
  })

test('a half turn on the 45 s feed is followed without wild error', () => {
  const seen = watch(fly(190, HALF_TURN), 45, 10)
  assert.ok(seen.error < 3500, `${Math.round(seen.error)} m`)
})

for (const [every, age] of [[5, 2], [20, 3], [20, 10]])
  test(`a landing plane rolls on without stop and jump, feed ${every} s, ${age} s old`, () => {
    const seen = watch(fly(150, LANDING), every, age)
    assert.ok(seen.error < 150, `${Math.round(seen.error)} m`)
    assert.ok(seen.knots < 155, `${Math.round(seen.knots)} kt`)
    assert.ok(seen.backM < 10, `${Math.round(seen.backM)} m backwards`)
    assert.ok(seen.stillS < 8, `${seen.stillS} s still`)
  })

for (const [every, age, metres] of [[5, 2, 60], [20, 3, 550]])
  test(`a plane taking off runs along the runway, feed ${every} s, ${age} s old`, () => {
    const seen = watch(fly(0, TAKE_OFF), every, age)
    assert.ok(seen.error < metres, `${Math.round(seen.error)} m`)
    assert.ok(seen.knots < 450, `${Math.round(seen.knots)} kt`)
    assert.ok(seen.backM < 1, `${Math.round(seen.backM)} m backwards`)
  })

test('a plane that rolls coasts only a short way when the signal stops', () => {
  const tracker = new Tracker({ coastMs: 90_000, easeMs: 30_000, snapM: 2500, arcMs: 20_000 })
  tracker.update([{ id: 'a', lon: 107, lat: 0, at: 0, speed: 10, course: 90, moving: true, grounded: true }], 0)
  const at = (t: number) => (tracker.pose('a', t)!.lon - 107) * M_PER_DEG
  assert.ok(Math.abs(at(15_000) - 150) < 0.1)
  assert.ok(at(300_000) < 230)
})

test('ships, tracked without arcs, keep a straight course', () => {
  const tracker = new Tracker({ coastMs: 480_000, easeMs: 120_000, snapM: 3000 })
  tracker.update([{ id: 'a', lon: 107, lat: 0, at: 0, speed: 8, course: 60, moving: true }], 0)
  tracker.update([{ id: 'a', lon: 107.004, lat: 0.0015, at: 60_000, speed: 8, course: 90, moving: true }], 60_000)
  const [a, b] = [tracker.pose('a', 100_000)!, tracker.pose('a', 160_000)!]
  assert.equal(b.course, 90)
  assert.ok(Math.abs(b.lat - a.lat) < 1e-9)
})
