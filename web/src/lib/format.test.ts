import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatAgo } from './format.ts'

const ago = (seconds: number) => formatAgo(0, seconds * 1000)

test('an age never counts an hour or a day that is not over', () => {
  assert.equal(ago(5), 'just now')
  assert.equal(ago(59.7), '59 s ago')
  assert.equal(ago(119), '1 min ago')
  assert.equal(ago(59.9 * 60), '59 min ago')
  assert.equal(ago(91 * 60), '1 h ago')
  assert.equal(ago(119 * 60), '1 h ago')
  assert.equal(ago(47.9 * 3600), '47 h ago')
  assert.equal(ago(71 * 3600), '2 days ago')
})
