import assert from 'node:assert/strict'
import { test } from 'node:test'
import { framesNeeded } from './framesNeeded.ts'

test('play loads the next pictures first, a few at a time, and keeps what is there', () => {
  assert.deepEqual([...framesNeeded(3, 13, true, 3)], [3, 4, 5])
  const there = new Set([3, 4, 5, 1])
  assert.deepEqual([...framesNeeded(3, 13, true, 3, (i) => there.has(i))].sort((a, b) => a - b), [1, 3, 4, 5, 6, 7, 8])
  assert.equal(framesNeeded(3, 13, true, 3, () => true).size, 13)
})

test('a still picture loads only itself', () => {
  assert.deepEqual([...framesNeeded(3, 13, false, 3)], [3])
})

test('the picture on screen stays until the next one is there', () => {
  assert.deepEqual([...framesNeeded(3, 13, false, 7)], [3, 7])
  assert.deepEqual([...framesNeeded(3, 13, false, -1)], [3])
  assert.deepEqual([...framesNeeded(3, 5, false, 9)], [3])
})
