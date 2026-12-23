import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hoursAhead, whenAt } from './smokeTimes.ts'

const HOUR = 3600_000
const now = Date.UTC(2026, 11, 23, 3, 0)

test('a time is told as today, tomorrow or with its date', () => {
  assert.equal(whenAt(now + 6 * HOUR, now, 'WIB'), '16:00 WIB')
  assert.equal(whenAt(now + 24 * HOUR, now, 'WIB'), 'Tomorrow 10:00 WIB')
  assert.equal(whenAt(now - 24 * HOUR, now, 'WIB'), '22 Dec, 10:00 WIB')
  assert.equal(whenAt(now + 48 * HOUR, now, 'WIB'), '25 Dec, 10:00 WIB')
})

test('hours that have passed are left out', () => {
  assert.deepEqual(hoursAhead(now, 25, now), [6, 12, 24])
  assert.deepEqual(hoursAhead(now - 7 * HOUR, 25, now), [12, 24])
  assert.deepEqual(hoursAhead(now - 41 * HOUR, 25, now), [])
  assert.deepEqual(hoursAhead(now, 10, now), [6])
})
