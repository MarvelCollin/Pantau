import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Tracker, type Fix } from '../motion/tracker.ts'
import { drawnHeight } from './planeHeight.ts'

const BANDUNG = 743
const lift = 1.35
const relief = { metres: BANDUNG, relief: true, lift }
const flat = { metres: BANDUNG, relief: false, lift }

test('a parked plane stands on the terrain, or on the flat map without terrain', () => {
  assert.deepEqual(drawnHeight({ height: 0, landed: 1 }, relief), { floor: BANDUNG * lift, top: BANDUNG * lift })
  assert.deepEqual(drawnHeight({ height: 728, landed: 1 }, flat), { floor: 0, top: 0 })
})

test('final approach is near the ground on both maps', () => {
  const onRelief = drawnHeight({ height: 800, landed: 0 }, relief)
  const onFlat = drawnHeight({ height: 800, landed: 0 }, flat)
  assert.ok(Math.abs(onRelief.top - onRelief.floor - 57 * lift) < 1)
  assert.ok(Math.abs(onFlat.top - 57 * lift) < 1)
})

test('a plane is never drawn under the ground', () => {
  for (const height of [0, 500, 700, 743]) {
    const { floor, top } = drawnHeight({ height, landed: 0 }, relief)
    assert.ok(top >= floor)
  }
})

test('cruise height does not follow the hills on a flat map', () => {
  assert.equal(drawnHeight({ height: 10_000, landed: 0 }, { ...flat, metres: 3000 }).top, 10_000 * lift)
})

test('on a flat map a higher plane is always drawn higher', () => {
  let last = -1
  for (let height = BANDUNG; height < 5000; height += 20) {
    const { top } = drawnHeight({ height, landed: 0 }, flat)
    assert.ok(top > last || height === BANDUNG)
    last = top
  }
})

for (const [name, ground] of [['terrain', relief], ['flat map', flat]] as const) {
  test(`landing and take off at Bandung keep a gentle height, ${name}`, () => {
    const tracker = new Tracker({ coastMs: 90_000, easeMs: 30_000, snapM: 2500, arcMs: 20_000 })
    const fix = (at: number, metres: number, over: Partial<Fix>): Fix => ({ id: 'a', lon: 107.5 + metres / 110_514, lat: -6.9, at, speed: 69, course: 90, moving: true, ...over })
    const feed = [
      fix(0, 0, { height: 820, climb: -3.5 }),
      fix(20_000, 1380, { height: 750, climb: -3.5 }),
      fix(40_000, 2600, { grounded: true, speed: 40 }),
      fix(60_000, 3100, { grounded: true, speed: 10 }),
      fix(80_000, 3800, { grounded: true, speed: 60 }),
      fix(100_000, 5100, { height: 900, climb: 10 }),
      fix(120_000, 6480, { height: 1100, climb: 10 }),
    ]
    let last: number | undefined
    let fastest = 0
    for (let t = 0; t < 140_000; t += 100) {
      if (t % 20_000 === 0) tracker.update([feed[t / 20_000]], t)
      const { floor, top } = drawnHeight(tracker.pose('a', t)!, ground)
      assert.ok(top >= floor - 1e-6)
      if (t > 56_000 && t < 99_000) assert.ok(Math.abs(top - floor) < 1, `${top - floor} m above the ground at ${t}`)
      if (last !== undefined) fastest = Math.max(fastest, Math.abs(top - last) * 10)
      last = top
    }
    assert.ok(fastest < 110, `${Math.round(fastest)} m/s up or down`)
  })
}
