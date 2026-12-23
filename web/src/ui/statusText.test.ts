import assert from 'node:assert/strict'
import { test } from 'node:test'
import { statusText } from './statusText.ts'

const now = 1_800_000_000_000
const minute = 60_000

test('no zero is told from planes older than 90 seconds', () => {
  assert.equal(statusText('flights', { state: 'ready', count: 0, note: 'in view', fetchedAt: now - 95_000 }, true, now).text, 'Late, the last answer is from 1 min ago')
  assert.equal(statusText('flights', { state: 'stale', count: 0, note: 'in view', fetchedAt: now - 2 * minute }, true, now).text, 'Late, the last answer is from 2 min ago')
  assert.equal(statusText('flights', { state: 'ready', count: 0, note: 'in view', fetchedAt: now - 20_000 }, true, now).text, '0 in view')
})

test('a late count keeps its number and its age', () => {
  assert.equal(statusText('air', { state: 'stale', count: 12, note: 'stations', fetchedAt: now - 5 * 60 * minute }, true, now).text, '12 stations. Late, from 5 h ago')
})

test('a missing part is told behind the count', () => {
  assert.equal(statusText('cameras', { state: 'ready', count: 3, note: 'of 4 online', fetchedAt: now, missing: ['Bina Marga'] }, true, now).text, '3 of 4 online. Part is missing: Bina Marga')
})
