import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distanceKm } from '../lib/geo.js'
import { sourceTime } from './adsb.js'
import { mergeByFix, toFlight } from './flights.js'
import { chooseLeg } from './legs.js'
import { REGION_MAX_AGE_MS, RegionRotation, REGIONS } from './regions.js'

const now = 1_797_964_300_123

test('the fix time is absolute, in ms and not rounded', () => {
  const flight = toFlight({ hex: 'a', lat: 1, lon: 2, seen_pos: 3.217 }, now, new Set())
  assert.equal(flight?.fixAt, now - 3217)
})

test('source time accepts seconds and ms and is never ahead of the receiving clock', () => {
  assert.equal(sourceTime(now / 1000 - 1, now), now - 1000)
  assert.equal(sourceTime(now - 400, now), now - 400)
  assert.equal(sourceTime(now + 9000, now), now)
  assert.equal(sourceTime(undefined, now), now)
})

test('ground equipment, towers and old positions are dropped, unknown values are null', () => {
  const base = { hex: 'a', lat: 1, lon: 2, seen_pos: 1 }
  for (const category of ['C1', 'C2', 'C3', 'C4', 'C5']) assert.equal(toFlight({ ...base, category }, now, null), null)
  assert.equal(toFlight({ ...base, t: 'TWR' }, now, null), null)
  assert.equal(toFlight({ ...base, seen_pos: 61 }, now, null), null)
  const plain = toFlight(base, now, null)
  assert.deepEqual([plain?.category, plain?.track, plain?.military], [null, null, null])
  const heavy = toFlight({ ...base, category: 'A5', track: 0 }, now, new Set())
  assert.deepEqual([heavy?.category, heavy?.track, heavy?.military], ['A5', 0, false])
  assert.equal(toFlight({ ...base, dbFlags: 1 }, now, null)?.military, true)
  assert.equal(toFlight(base, now, new Set(['a']))?.military, true)
})

test('the newest fix wins whatever the order of the lists', () => {
  const old = { hex: 'a', fixAt: 100, lat: 1 }
  const fresh = { hex: 'a', fixAt: 200, lat: 2 }
  assert.deepEqual(mergeByFix([[old], [fresh]]), [fresh])
  assert.deepEqual(mergeByFix([[fresh], [old, { hex: 'b', fixAt: 1, lat: 0 }]]).length, 2)
  assert.equal(mergeByFix([[fresh], [old]])[0].lat, 2)
})

const airports = {
  KUL: { lat: 2.746, lon: 101.71 },
  SIN: { lat: 1.35, lon: 103.994 },
  ADD: { lat: 8.978, lon: 38.799 },
  HYD: { lat: 17.231, lon: 78.43 },
  BAH: { lat: 26.271, lon: 50.634 },
  CGK: { lat: -6.126, lon: 106.656 },
  DPS: { lat: -8.748, lon: 115.167 },
}
const { KUL, SIN, ADD, HYD, BAH, CGK, DPS } = airports
const air = { ground: false, vertFpm: 0 }

test('a climb out of the middle stop is on the next leg, a descent into it on the previous one', () => {
  const stops = [KUL, SIN, ADD]
  assert.equal(chooseLeg(stops, { ...air, lat: 1.25, lon: 103.9, track: 202, vertFpm: 1800 }), 1)
  assert.equal(chooseLeg(stops, { ...air, lat: 0.8063, lon: 103.3929, track: 242, vertFpm: 1152 }), 1)
  assert.equal(chooseLeg(stops, { ...air, lat: 1.6, lon: 103.6, track: 130, vertFpm: -900 }), 0)
})

test('heading decides between the way out and the way back', () => {
  const stops = [CGK, DPS, CGK]
  const middle = { ...air, lat: -7.3, lon: 110.5 }
  assert.equal(chooseLeg(stops, { ...middle, track: 105 }), 0)
  assert.equal(chooseLeg(stops, { ...middle, track: 285 }), 1)
})

test('a large detour, a plane flying away and an undecided stop give no route', () => {
  assert.equal(chooseLeg([HYD, BAH], { ...air, lat: 4.019, lon: 101.1083, track: 154, vertFpm: -64 }), null)
  assert.equal(chooseLeg([CGK, DPS], { ...air, lat: -7.3, lon: 110.5, track: 285 }), null)
  assert.equal(chooseLeg([CGK, DPS], { ...air, lat: -8.6, lon: 115.0, track: 285, vertFpm: 1900 }), null)
  assert.equal(chooseLeg([KUL, SIN, ADD], { ground: true, lat: 1.35, lon: 103.99, track: null }), null)
})

test('the usual two airport route is kept on the ground, in the climb, in cruise and on approach', () => {
  const stops = [CGK, DPS]
  assert.equal(chooseLeg(stops, { ground: true, lat: -6.12, lon: 106.65, track: null }), 0)
  assert.equal(chooseLeg(stops, { ...air, lat: -6.0, lon: 106.5, track: 250, vertFpm: 2200 }), 0)
  assert.equal(chooseLeg(stops, { ...air, lat: -7.3, lon: 110.5, track: 105 }), 0)
  assert.equal(chooseLeg(stops, { ...air, lat: -8.6, lon: 115.0, track: 285, vertFpm: -700 }), 0)
})

test('21 regions leave less than 1% of the box uncovered and reach the far cities', () => {
  assert.equal(REGIONS.length, 21)
  assert.equal(new Set(REGIONS.map((r) => r.name)).size, 21)
  const covered = (lat: number, lon: number) => REGIONS.some((r) => distanceKm(r, { lat, lon }) <= 463)
  let total = 0
  let open = 0
  for (let lat = -11; lat <= 6; lat += 0.5) {
    for (let lon = 95; lon <= 141; lon += 0.5) {
      total++
      if (!covered(lat, lon)) open++
    }
  }
  assert.ok(open / total < 0.01, `${open} of ${total}`)
  for (const [lat, lon] of [
    [0, 109.3],
    [-10.2, 123.6],
    [-8.5, 140.4],
    [-0.9, 134.1],
    [3.3, 117.6],
    [3.9, 108.4],
    [-8.6, 122.2],
  ])
    assert.ok(covered(lat, lon), `${lat},${lon}`)
})

test('the first pass takes every region, later passes rotate through the oldest', () => {
  const rotation = new RegionRotation<number>(REGIONS, 11)
  const first = rotation.take(now)
  assert.equal(first.length, 21)
  assert.equal(rotation.take(now).length, 0)
  first.forEach((r, i) => rotation.succeed(r.name, { items: [i], fetchedAt: now + i }, now + i))

  const second = rotation.take(now + 45_000).map((r) => r.name)
  assert.deepEqual(second, first.slice(0, 11).map((r) => r.name))
  for (const name of second) rotation.succeed(name, { items: [], fetchedAt: now + 45_000 }, now + 45_000)
  const third = rotation.take(now + 90_000).map((r) => r.name)
  assert.deepEqual(third.slice(0, 10), first.slice(11).map((r) => r.name))
})

test('regions with aircraft are refreshed on every pass and the empty ones before their copy expires', () => {
  const rotation = new RegionRotation<number>(REGIONS, 11)
  const busy = new Set(REGIONS.filter((_, i) => i % 3 === 0).map((r) => r.name))
  const loadedAt = new Map<string, number>()
  for (let t = now; t < now + 20 * 45_000; t += 45_000) {
    const taken = rotation.take(t).map((r) => r.name)
    assert.deepEqual(new Set(taken.slice(0, busy.size)), t === now ? new Set(REGIONS.slice(0, busy.size).map((r) => r.name)) : busy)
    for (const name of taken) {
      rotation.succeed(name, { items: busy.has(name) ? [1, 2, 3, 4] : [], fetchedAt: t }, t)
      loadedAt.set(name, t)
    }
    for (const at of loadedAt.values()) assert.ok(t - at < REGION_MAX_AGE_MS)
    assert.deepEqual(rotation.missing(t), [])
  }
})

test('a failed region is named, keeps its last copy for a while and rests before the next try', () => {
  const rotation = new RegionRotation<number>(REGIONS.slice(0, 2), 2)
  const [a, b] = rotation.take(now)
  rotation.succeed(a.name, { items: [1], fetchedAt: now }, now)
  rotation.fail(b.name, now)
  assert.deepEqual(rotation.missing(now), [b.name])
  assert.deepEqual(rotation.take(now + 5000), [])
  assert.deepEqual(rotation.take(now + 21_000).map((r) => r.name), [b.name])
  assert.deepEqual(rotation.take(now + 26_000).map((r) => r.name), [a.name])
  rotation.fail(a.name, now + 27_000)
  assert.deepEqual(rotation.missing(now + 27_000), [a.name, b.name])
  assert.equal(rotation.usable(now + 27_000).length, 1)
  assert.equal(rotation.usable(now + REGION_MAX_AGE_MS + 1).length, 0)
})
