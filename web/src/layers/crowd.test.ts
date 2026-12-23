import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CROWD_ZOOM, gather, type Placed } from './crowd.ts'

const port = (name: string, lon: number, lat: number, count: number): Placed[] => Array.from({ length: count }, (_, i) => ({ id: `${name}${i}`, at: [lon + (i % 10) * 0.02, lat + Math.floor(i / 10) * 0.02] }))
const fleet = [...port('batam', 103.8, 1.1, 80), ...port('surabaya', 112.7, -7.2, 30), ...port('ambon', 128.2, -3.7, 2)]

test('far away, busy ports become one number each and lone ships stay ships', () => {
  const { crowds, alone } = gather(fleet, 3.2)
  assert.deepEqual(crowds.map((c) => c.members.length).sort((a, b) => a - b), [30, 80])
  assert.equal(alone.length, 2)
})

test('no ship is lost or counted twice at any zoom', () => {
  for (let zoom = 1.6; zoom < 12; zoom += 0.3) {
    const { crowds, alone } = gather(fleet, zoom)
    const ids = [...crowds.flatMap((c) => c.members), ...alone].map((s) => s.id)
    assert.equal(new Set(ids).size, fleet.length)
    assert.equal(ids.length, fleet.length)
  }
})

test('close by every ship is drawn', () => {
  assert.equal(gather(fleet, CROWD_ZOOM).crowds.length, 0)
})

test('opening crowds again and again always ends at single ships', () => {
  let zoom = 1.6
  for (let taps = 0; taps < 8 && zoom < CROWD_ZOOM; taps++) {
    const biggest = gather(fleet, zoom).crowds.sort((a, b) => b.members.length - a.members.length)[0]
    if (!biggest) return
    assert.ok(biggest.zoom >= Math.min(zoom + 1, 11))
    zoom = biggest.zoom
  }
  assert.ok(zoom >= CROWD_ZOOM)
})
