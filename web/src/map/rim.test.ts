import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liftOverRim } from './rim.ts'

const summit: [number, number] = [125.45, 3.68]
const metresFrom = ([lon, lat]: [number, number]) => Math.hypot((lon - summit[0]) * 111_320 * Math.cos((summit[1] * Math.PI) / 180), (lat - summit[1]) * 111_320)

test('a mark on a cone stays on the ground', () => {
  assert.equal(liftOverRim(summit, (at) => 3000 - metresFrom(at) * 0.6), 0)
  assert.equal(liftOverRim(summit, () => 0), 0)
})

test('a mark in a crater rises until the rim no longer hides it', () => {
  const crater = (at: [number, number]) => (metresFrom(at) > 550 && metresFrom(at) < 950 ? 1000 : 300)
  const lift = liftOverRim(summit, crater)
  assert.ok(lift > 600 && lift < 700, String(lift))
})
