import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fenced, isStrayed } from './region.ts'

test('the country button shows once the centre leaves Indonesia', () => {
  assert.equal(isStrayed([118, -2.5]), false)
  assert.equal(isStrayed([118, -30]), true)
  assert.equal(isStrayed([-173.6, 0]), true)
  assert.equal(isStrayed([478, -2.5]), false)
})

test('a drag to the pole or the far Pacific comes back to the edge of the region', () => {
  assert.equal(fenced([118, -20]), undefined)
  assert.deepEqual(fenced([118, -85]), [118, -25])
  assert.deepEqual(fenced([-173.6, 0]), [155, 0])
  assert.deepEqual(fenced([10, 60]), [80, 25])
})
