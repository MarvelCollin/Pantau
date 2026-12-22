import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gridOf, hazeColor, hazeStops, pmAt, type SmokeCell } from './haze.ts'

test('haze between two forecast steps is blended and gaps use the known side', () => {
  const cell: SmokeCell = [0, 110, 3, 90, 10, 30, -1]
  assert.equal(pmAt(cell, 0, 3), 10)
  assert.equal(pmAt(cell, 1.5, 3), 20)
  assert.equal(pmAt(cell, 5, 3), 30)
})

test('cells land in their own slot with an empty border', () => {
  const grid = gridOf([
    [-2, 110, 0, 0, 5],
    [0, 113, 0, 0, 9],
  ])!
  assert.deepEqual([grid.west, grid.east, grid.south, grid.north], [109, 114, -3, 1])
  assert.equal(grid.cells[1 * grid.columns + 1]?.[4], 5)
  assert.equal(grid.cells[3 * grid.columns + 4]?.[4], 9)
  assert.equal(grid.cells[0], undefined)
  assert.equal(gridOf([]), null)
})

test('clean air is clear and heavy smoke keeps the last colour', () => {
  assert.equal(hazeColor(5, hazeStops.light)[3], 0)
  assert.equal(hazeColor(900, hazeStops.light)[3], 0.74)
})
