import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampInsets, isRevealed, openCentre, openRect } from './viewport.ts'

const phone = { width: 390, height: 844 }
const sheet = { top: 64, right: 0, bottom: 420, left: 0 }

test('the centre of the open map sits above the sheet', () => {
  assert.deepEqual(openCentre(phone, sheet), { x: 195, y: 244 })
})

test('an item under the sheet is not revealed', () => {
  assert.equal(isRevealed({ x: 195, y: 600 }, phone, sheet, 48), false)
  assert.equal(isRevealed({ x: 195, y: 240 }, phone, sheet, 48), true)
})

test('an item touching the edge of the sheet is not revealed', () => {
  assert.equal(isRevealed({ x: 195, y: 410 }, phone, sheet, 48), false)
})

test('the open centre always counts as revealed, even in a thin gap', () => {
  const full = { top: 64, right: 0, bottom: 760, left: 0 }
  assert.equal(isRevealed(openCentre(phone, full), phone, full, 48), true)
})

test('insets never swallow the whole map', () => {
  const r = openRect(phone, { top: 500, right: 300, bottom: 500, left: 300 })
  assert.ok(r.right - r.left >= 79.99 && r.bottom - r.top >= 79.99)
  assert.deepEqual(clampInsets(phone, { top: -5, right: 0, bottom: 0, left: 0 }), { top: 0, right: 0, bottom: 0, left: 0 })
})
