import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellsFor } from './cells.ts'

test('a city view needs one cell', () => {
  assert.deepEqual(cellsFor({ center: [106.8, -6.2], bounds: [106, -6.8, 107.4, -5.7] }), [{ lat: -5, lon: 105 }])
})

test('a wide view loads the nearest cells, capped', () => {
  const cells = cellsFor({ center: [112, -5], bounds: [102, -11, 122, 1] })
  assert.equal(cells.length, 4)
  assert.deepEqual(cells[0], { lat: -5, lon: 110 })
})
