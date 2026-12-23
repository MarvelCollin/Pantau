import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LayerStatus } from '../state/store'
import { leadFor } from './leads.ts'

const now = 1_800_000_000_000
const ready = (count: number, age = 0, over: Partial<LayerStatus> = {}): LayerStatus => ({ state: 'ready', count, fetchedAt: now - age, ...over })

test('an empty sky is only told from a fresh answer', () => {
  assert.equal(leadFor('sky', { flights: ready(0, 20_000) }, true, now)?.title, 'No planes on this part of the map')
  const late = leadFor('sky', { flights: ready(0, 95_000) }, true, now)
  assert.equal(late?.title, 'Plane data is late')
  assert.match(late!.sub, /1 min ago/)
  assert.equal(leadFor('sky', { flights: ready(0, 150_000, { state: 'error' }) }, true, now)?.title, 'Plane data is late')
})

test('an empty sky with missing regions is not called empty', () => {
  assert.equal(leadFor('sky', { flights: ready(0, 5_000, { missing: ['Papua'] }) }, true, now)?.sub, 'Part is missing: Papua')
})

test('offline is told before late', () => {
  assert.equal(leadFor('sky', { flights: ready(0, 95_000) }, false, now)?.title, 'You are offline')
})

test('old answers do not promise that there is no fire, flood or camera', () => {
  const old = { state: 'stale' as const }
  assert.equal(leadFor('fire', { karhutla: ready(0, 9e6, old) }, true, now)?.title, 'Fire data is late')
  assert.equal(leadFor('rain', { reports: ready(4, 9e6, old) }, true, now)?.title, 'Flood reports are late')
  assert.equal(leadFor('cameras', { cameras: ready(0, 9e6, old) }, true, now)?.title, 'Camera data is late')
  assert.equal(leadFor('fire', { karhutla: ready(0) }, true, now)?.title, 'No forest fires seen today')
})

test('the camera list names what is missing', () => {
  assert.equal(leadFor('cameras', { cameras: ready(9, 0, { missing: ['LTA Singapore'] }) }, true, now)?.sub, 'Part is missing: LTA Singapore')
})
