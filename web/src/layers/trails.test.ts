import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TrailBook, trailLine } from './trails.ts'
import { greatCircle, unwrap } from '../lib/geo.ts'

test('a trail starts over when a point lies behind the plane', () => {
  const book = new TrailBook()
  book.record([{ id: 'a', lon: 110, lat: -6, t: 1000, course: 90 }], 1000)
  book.record([{ id: 'a', lon: 109.8, lat: -6, t: 2000, course: 90 }], 2000)
  assert.equal(book.get('a').length, 1)
})

test('trails that ended long ago are forgotten', () => {
  const book = new TrailBook()
  book.record([{ id: 'a', lon: 110, lat: -6, t: 1000 }], 1000)
  book.record([{ id: 'b', lon: 111, lat: -6, t: 91 * 60_000 }], 91 * 60_000)
  assert.equal(book.size, 1)
})

test('a line over the date line never crosses the world', () => {
  const line = greatCircle([103.99, 1.36], [-118.4, 33.94])
  for (let i = 1; i < line.length; i++) assert.ok(Math.abs(line[i][0] - line[i - 1][0]) < 30)
  assert.deepEqual(unwrap([[179, 0], [-179, 0]]), [[179, 0], [181, 0]])
})

test('only recent points are drawn, ending at the plane', () => {
  const line = trailLine([{ t: 0, lon: 1, lat: 1 }, { t: 100, lon: 2, lat: 2 }], [3, 3], 50)
  assert.deepEqual(line, [[2, 2], [3, 3]])
})
