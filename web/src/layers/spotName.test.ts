import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spotName } from './spotName.ts'

test('a spot is named after the closest known town', () => {
  assert.equal(spotName(104.76, -2.98), 'Near Palembang')
  assert.match(spotName(104.76, -2.4), /^\d+ km north of Palembang$/)
})

test('a spot far from every known town gets no odd name', () => {
  assert.equal(spotName(-30, 50), 'This spot')
})
