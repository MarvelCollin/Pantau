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
