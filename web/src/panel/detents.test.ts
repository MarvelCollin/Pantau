import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverOf, flingTarget, sheetStops } from './detents.ts'

test('the map keeps more than half of the phone at the first two stops', () => {
  for (const height of [568, 640, 740, 844, 932]) {
    const stops = sheetStops(height, 140, 60)
    assert.ok(stops.peek < stops.half && stops.half < stops.full)
    assert.ok(stops.half <= height * 0.46, `${height}`)
  }
})

test('large text grows the peek but never past the map', () => {
  assert.equal(sheetStops(844, 600, 60).peek, Math.round(844 * 0.42))
})

test('a slow release goes to the closest stop, a flick to the next one', () => {
  const stops = { peek: 150, half: 370, full: 780 }
  assert.equal(flingTarget(300, 0, stops), 'half')
  assert.equal(flingTarget(200, 0, stops), 'peek')
  assert.equal(flingTarget(200, -1, stops), 'half')
  assert.equal(flingTarget(400, -1, stops), 'full')
  assert.equal(flingTarget(700, 1, stops), 'half')
  assert.equal(flingTarget(300, 1, stops), 'peek')
})

test('short content does not open an empty sheet', () => {
  const stops = sheetStops(844, 120, 60, 300)
  assert.equal(stops.full, 300)
  assert.equal(stops.half, 300)
  assert.ok(stops.peek < 300)
})

test('the map controls leave only when the panel takes their room', () => {
  assert.equal(coverOf(844, 371, 68, 90), 'low')
  assert.equal(coverOf(640, 282, 68, 90), 'low')
  assert.equal(coverOf(844, 440, 68, 90), 'low')
  assert.equal(coverOf(844, 620, 68, 0), 'high')
  assert.equal(coverOf(844, 784, 68, 0), 'whole')
})

test('at 400 percent zoom the player shows only above the lowest panel', () => {
  assert.equal(coverOf(256, 107, 68, 60), 'low')
  assert.equal(coverOf(256, 196, 68, 60), 'whole')
})
