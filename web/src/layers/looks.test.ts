import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lookOf } from './looks.ts'

test('a report keeps the shape it has on the map', () => {
  assert.equal(lookOf('reports', { type: 'wind' }).shape, 'wind')
  assert.equal(lookOf('reports', { type: 'flood' }).shape, 'drop')
  assert.equal(lookOf('reports', { type: 'landslide' }).shape, 'drop')
})

test('crew work is told apart from a crew post', () => {
  assert.deepEqual(['post', 'suppression', 'groundcheck'].map((kind) => lookOf('firecrews', { kind }).shape), ['flag', 'drop', 'check'])
})

test('colour follows the level, the sureness and the emergency', () => {
  assert.equal(lookOf('volcanoes', { level: 3 }).color, 'var(--lvl-3)')
  assert.equal(lookOf('karhutla', { conf: 'm' }).color, 'var(--lvl-3)')
  assert.equal(lookOf('flights', { shape: 'heli', tone: 'emergency' }).color, 'var(--lvl-4)')
  assert.equal(lookOf('flights').shape, 'jet')
})
