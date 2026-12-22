import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Tracker, coastSeconds, frameInterval, turnBetween, type Fix } from './tracker.ts'

const options = { coastMs: 60_000, easeMs: 30_000, snapM: 20_000 }
const jet = (over: Partial<Fix>): Fix => ({ id: 'a', lon: 107, lat: -6, at: 0, speed: 230, course: 90, moving: true, ...over })
const metresEast = (from: number, to: number, lat = -6) => (to - from) * 111_320 * Math.cos((lat * Math.PI) / 180)

function run(tracker: Tracker, from: number, to: number) {
  const out = []
  for (let t = from; t <= to; t += 16) out.push(tracker.pose('a', t)!)
  return out
}

test('moves along the course at the reported speed', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({})], 0)
  assert.ok(Math.abs(metresEast(107, tracker.pose('a', 10_000)!.lon) - 2300) < 1)
})

test('does not jump when a new fix disagrees with the prediction', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({})], 0)
  const before = tracker.pose('a', 20_000)!
  tracker.update([jet({ at: 18_000, lon: 107.03, lat: -6.01, course: 100 })], 20_000)
  const after = tracker.pose('a', 20_000)!
  assert.ok(Math.abs(metresEast(before.lon, after.lon)) < 0.5)
  assert.ok(Math.abs(before.lat - after.lat) < 1e-6)
  assert.ok(Math.abs(turnBetween(before.course, after.course)) < 1e-6)
})

test('never moves backwards when the prediction ran ahead of the new fix', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({})], 0)
  tracker.update([jet({ at: 20_000, lon: 107 + (230 * 20 - 900) / (111_320 * Math.cos((6 * Math.PI) / 180)) })], 20_000)
  const path = run(tracker, 20_000, 40_000)
  for (let i = 1; i < path.length; i++) assert.ok(path[i].lon >= path[i - 1].lon, `step ${i} went back`)
})

test('ends exactly on the new track after the blend', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({})], 0)
  const fix = jet({ at: 20_000, lon: 107.05, lat: -6.002 })
  tracker.update([fix], 20_000)
  const fresh = new Tracker(options)
  fresh.update([fix], 20_000)
  const a = tracker.pose('a', 45_000)!
  const b = fresh.pose('a', 45_000)!
  assert.ok(Math.abs(a.lon - b.lon) < 1e-9 && Math.abs(a.lat - b.lat) < 1e-9)
})

test('ignores a fix that is not newer', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({ at: 10_000 })], 10_000)
  const before = tracker.pose('a', 15_000)
  tracker.update([jet({ at: 9_000, lon: 110 })], 15_000)
  assert.deepEqual(tracker.pose('a', 15_000), before)
})

test('coasts, then slows to a stop when no fix arrives', () => {
  assert.equal(coastSeconds(30_000, options), 30)
  const end = coastSeconds(90_000, options)
  assert.equal(coastSeconds(500_000, options), end)
  assert.equal(end, 75)
})

test('snaps instead of sliding across the map after a long gap', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({})], 0)
  tracker.update([jet({ at: 100_000, lon: 112 })], 100_000)
  assert.ok(Math.abs(tracker.pose('a', 100_000)!.lon - 112) < 1e-9)
})

test('parked aircraft and items without a course stay put', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({ moving: false }), jet({ id: 'b', course: undefined })], 0)
  assert.equal(tracker.pose('a', 60_000)!.lon, 107)
  assert.equal(tracker.pose('b', 60_000)!.lon, 107)
})

test('drops items that are gone from the feed', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({}), jet({ id: 'b' })], 0)
  tracker.update([jet({ at: 1000 })], 1000)
  assert.equal(tracker.size, 1)
  assert.equal(tracker.pose('b', 1000), undefined)
})

test('crosses the antimeridian without a jump', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({ lon: 179.99, lat: 0 })], 0)
  tracker.update([jet({ lon: -179.99, lat: 0, at: 10_000 })], 10_000)
  const path = run(tracker, 10_000, 14_000)
  for (let i = 1; i < path.length; i++) assert.ok(Math.abs(turnBetween(path[i - 1].lon, path[i].lon)) < 0.001)
})

test('turns through north the short way', () => {
  assert.equal(turnBetween(350, 10), 20)
  assert.equal(turnBetween(10, 350), -20)
})

test('draws often only when the movement is visible', () => {
  assert.equal(frameInterval(230, -6, 2), 5000)
  assert.ok(frameInterval(230, -6, 12) < 60)
  assert.equal(frameInterval(0, -6, 12), 5000)
})

test('height follows the climb rate and never steps at a new fix', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({ height: 1000, climb: 12 })], 0)
  assert.ok(Math.abs(tracker.pose('a', 10_000)!.height - 1120) < 0.01)
  const before = tracker.pose('a', 20_000)!.height
  tracker.update([jet({ at: 18_000, lon: 107.0373, height: 1150, climb: 12 })], 20_000)
  let last = tracker.pose('a', 20_000)!.height
  assert.ok(Math.abs(last - before) < 0.01)
  for (let t = 20_016; t < 30_000; t += 16) {
    const next = tracker.pose('a', t)!.height
    assert.ok(Math.abs(next - last) < 1)
    last = next
  }
  assert.ok(Math.abs(last - (1150 + 12 * 12)) < 1)
})

test('a descent stops at the ground', () => {
  const tracker = new Tracker(options)
  tracker.update([jet({ height: 200, climb: -10 })], 0)
  assert.equal(tracker.pose('a', 40_000)!.height, 0)
})

test('a correction too small to see does not restart the fade', () => {
  const tracker = new Tracker({ ...options, snapM: 2500 })
  tracker.update([jet({})], 0)
  const far = jet({ at: 30_000, lon: 107.12, lat: -6 })
  tracker.update([far], 30_000, 20_000)
  assert.equal(tracker.pose('a', 30_000)!.shownFor, 30_000)
  const strict = new Tracker({ ...options, snapM: 2500 })
  strict.update([jet({})], 0)
  strict.update([far], 30_000)
  assert.equal(strict.pose('a', 30_000)!.shownFor, 0)
})
