import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shouldRetry } from './retry.ts'

test('a source that asked to stop is not asked again at once', () => {
  for (const status of [404, 429, 503]) assert.equal(shouldRetry(0, { status }), false)
})

test('other failures get two more tries', () => {
  assert.deepEqual([0, 1, 2].map((count) => shouldRetry(count, { status: 502 })), [true, true, false])
  assert.equal(shouldRetry(0, new Error('offline')), true)
})
