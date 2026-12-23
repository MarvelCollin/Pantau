import assert from 'node:assert/strict'
import { test } from 'node:test'
import { missingText, smokeAirMissing } from './missing.ts'

test('a missing part is told by name', () => {
  assert.equal(missingText('cameras', ['LTA Singapore']), 'Part is missing: LTA Singapore')
  assert.equal(missingText('firecrews', ['Ground checks', 'Suppression reports']), 'Part is missing: Ground checks and Suppression reports')
  assert.equal(missingText('flights', ['Java', 'Timor', 'Papua', 'Maluku', 'Sulawesi']), 'Part is missing: Java, Timor, Papua and 2 more')
  assert.equal(missingText('fires', []), undefined)
  assert.equal(missingText('fires', undefined), undefined)
})

test('smoke without air values says so instead of looking clean', () => {
  assert.equal(missingText('smoke', ['Open-Meteo Air Quality']), 'Smoke in the air is not available now')
  assert.equal(smokeAirMissing(['Open-Meteo Air Quality']), true)
  assert.equal(smokeAirMissing(['SiPongi']), false)
})

test('fires without the volcano list may hold volcano heat', () => {
  assert.match(missingText('karhutla', ['MAGMA'])!, /volcano/i)
})
