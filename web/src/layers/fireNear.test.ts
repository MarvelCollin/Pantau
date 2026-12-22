import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nearestFire, smokePassing } from './fireNear.ts'

test('the nearest hotspot is told with its side', () => {
  const near = nearestFire([104, -3], [
    { at: [104, -4], time: 1 },
    { at: [104.3, -3], time: 2 },
  ])
  assert.equal(near?.time, 2)
  assert.equal(near?.side, 'east')
  assert.equal(Math.round(near!.km), 33)
  assert.equal(nearestFire([0, 0], []), undefined)
})

test('smoke is told only when its path still has to pass here', () => {
  const plume = { regency: 'Ogan Ilir', path: [[104, -3], [104, -2], [104, -1], [104, 0]] as [number, number][] }
  assert.deepEqual(smokePassing([104.1, -1], [plume], 0), { from: 'Ogan Ilir', hour: 2 })
  assert.equal(smokePassing([104.1, -1], [plume], 3), undefined)
  assert.equal(smokePassing([110, -1], [plume], 0), undefined)
})
