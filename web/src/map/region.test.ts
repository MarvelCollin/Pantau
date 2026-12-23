import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ENOUGH_SHARE, fenced, isBehindGlobe, isStrayed, shareShown } from './region.ts'

test('the country button shows once the centre leaves Indonesia', () => {
  assert.equal(isStrayed([118, -2.5]), false)
  assert.equal(isStrayed([118, -30]), true)
  assert.equal(isStrayed([-173.6, 0]), true)
  assert.equal(isStrayed([478, -2.5]), false)
})

const zoomAt = (zoom: number, lat: number) => zoom + Math.log2(Math.cos((lat * Math.PI) / 180))

test('a drag to the pole or the far Pacific comes back to the edge of the region', () => {
  assert.equal(fenced([118, -20], 2.9), undefined)
  assert.deepEqual(fenced([118, -85], zoomAt(3, -85)), [118, -25])
  assert.deepEqual(fenced([-173.6, 0], 2.5), [155, 0])
  assert.deepEqual(fenced([10, 60], zoomAt(3, 60)), [80, 25])
})

test('the edge moves out while zooming in and is gone up close', () => {
  assert.equal(Math.round(fenced([116, -60], zoomAt(4, -60))![1]), -35)
  assert.equal(fenced([116, -32], zoomAt(4, -32)), undefined)
  assert.equal(fenced([116, -60], zoomAt(5.1, -60)), undefined)
  assert.equal(fenced([116, -27.3], 7.9), undefined)
})

test('satellites may be followed around the world but not over the poles', () => {
  assert.equal(fenced([-60, 40], 3, true), undefined)
  assert.deepEqual(fenced([-60, -80], zoomAt(3, -80), true), [-60, -55])
})

test('the pole itself is never taken for a close view', () => {
  assert.deepEqual(fenced([144, -90], -0.53, true), [144, -55])
  assert.deepEqual(fenced([118, 90], -0.6), [118, 25])
})

test('a place on the other side of the globe is behind it', () => {
  assert.equal(isBehindGlobe([118, -2.5], [-62, 2.5], 4.1, 1350), true)
  assert.equal(isBehindGlobe([118, -2.5], [13, 20], 2.5, 1266), true)
  assert.equal(isBehindGlobe([118, -2.5], [106.8, -6.2], 4.1, 1350), false)
  assert.equal(isBehindGlobe([179.9, 0], [-179.9, 0], 4.1, 1350), false)
  assert.equal(isBehindGlobe([112.9, -8.1], [113.2, -8], 12.6, 1266), false)
})

test('the share of the country on the screen is counted by area', () => {
  assert.equal(shareShown(() => true), 1)
  assert.equal(shareShown(([lon]) => lon < 118), 0.5)
  assert.ok(shareShown(([lon]) => lon > 104) > ENOUGH_SHARE)
  assert.ok(shareShown(([lon]) => lon > 112) < ENOUGH_SHARE)
})
