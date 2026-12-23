import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrivalZone, durationText, minutesLeft, phaseOf, progressOf, smoothArrival, type Leg } from './arrival.ts'

const leg: Leg = { from: [106.66, -6.13], to: [124.93, 1.55] }

test('a low plane just after takeoff is climbing, not cruising', () => {
  assert.equal(phaseOf({ at: [106.8, -6.0], altFt: 2025, ground: false, speedKt: 203, vertFpm: 0 }, leg), 'climbing')
})

test('a low plane near its destination is descending', () => {
  assert.equal(phaseOf({ at: [124.6, 1.4], altFt: 4000, ground: false, speedKt: 210, vertFpm: 0 }, leg), 'descending')
})

test('a short hop at low level still counts as cruising', () => {
  assert.equal(phaseOf({ at: [115.7, -8.6], altFt: 9000, ground: false, speedKt: 230, vertFpm: 0 }, { from: [115.17, -8.75], to: [116.28, -8.76] }), 'cruising')
})

test('a small bump in cruise is not a descent or a climb', () => {
  const long: Leg = { from: [110.46, 19.93], to: [174.79, -37.01] }
  const state = { at: [125, 2] as [number, number], altFt: 35_000, ground: false, speedKt: 470 }
  assert.equal(phaseOf({ ...state, vertFpm: -900 }, long), 'cruising')
  assert.equal(phaseOf({ ...state, vertFpm: 900 }, long), 'cruising')
})

test('the last minutes count down to the runway', () => {
  const near = (km: number, altFt: number) => minutesLeft({ at: [124.93, 1.55 - km / 111], altFt, ground: false, speedKt: 145, vertFpm: -700 }, leg, 'jet')
  assert.equal(near(2, 250), 0)
  assert.equal(near(20, 4000), 6)
  assert.equal(near(60, 12_000), 17)
})

test('distance left never exceeds the route', () => {
  const p = progressOf({ at: [106.5, -6.2], altFt: 1000, ground: false }, leg)
  assert.ok(p.left <= p.total)
  assert.ok(p.share >= 0)
})

test('arrival while climbing uses cruise speed, so it does not jump later', () => {
  const slow = minutesLeft({ at: [107, -6], altFt: 5000, ground: false, speedKt: 220, vertFpm: 2000 }, leg, 'jet')!
  const fast = minutesLeft({ at: [107, -6], altFt: 33000, ground: false, speedKt: 445, vertFpm: 0 }, leg, 'jet')!
  assert.equal(slow, fast)
})

test('no arrival on the ground', () => {
  assert.equal(minutesLeft({ at: [107, -6], altFt: 0, ground: true, speedKt: 10 }, leg, 'jet'), undefined)
})

test('arrival eases toward small changes and follows big ones', () => {
  assert.equal(smoothArrival(undefined, 5), 5)
  assert.equal(smoothArrival(1000_000, 1100_000), 1025_000)
  assert.equal(smoothArrival(0, 3600_000), 3600_000)
})

test('durations read naturally', () => {
  assert.equal(durationText(45), '45 min')
  assert.equal(durationText(120), '2 h')
  assert.equal(durationText(135), '2 h 15 min')
})

test('an arrival in Indonesia is told in the time of that airport', () => {
  const denpasar = { country: 'ID', lon: 115.17, lat: -8.75 }
  assert.equal(arrivalZone(denpasar, 'WIB'), 'WITA')
  assert.equal(arrivalZone({ ...denpasar, country: 'Indonesia' }, 'WIB'), 'WITA')
  assert.equal(arrivalZone({ country: 'SG', lon: 103.99, lat: 1.36 }, 'WIB'), 'WIB')
})

test('the start of the descent does not cut minutes off the arrival', () => {
  const at = (km: number, vertFpm: number) => minutesLeft({ at: [124.93, 1.55 - km / 111.2], altFt: 30_000, ground: false, speedKt: 440, vertFpm }, leg, 'jet')!
  assert.ok(Math.abs(at(206, 0) - at(187, -1500)) <= 3)
})

test('a level plane in a head wind arrives at its own speed', () => {
  const far: Leg = { from: [106.66, -6.13], to: [129.13, -6.13] }
  const at = (speedKt: number, altFt: number) => minutesLeft({ at: [106.7, -6.13], altFt, ground: false, speedKt, vertFpm: 0 }, far, 'jet')!
  const km = 2480
  assert.ok(Math.abs(at(380, 34_000) - (km / (380 * 1.852)) * 60 - 10) < 3)
  assert.ok(at(380, 34_000) - at(445, 34_000) >= 25)
  assert.equal(at(300, 18_000), at(445, 18_000))
})

test('a plane without a known climb rate and route is only in the air', () => {
  assert.equal(phaseOf({ at: [107, -6.4], altFt: 14375, ground: false }), 'flying')
  assert.equal(phaseOf({ at: [107, -6.4], altFt: 14375, ground: false, vertFpm: 0 }), 'cruising')
})
