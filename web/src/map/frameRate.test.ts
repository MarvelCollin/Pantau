import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FrameRate } from './frameRate.ts'

function first(gaps: number[]): number | undefined {
  const rate = new FrameRate()
  for (const gap of gaps) {
    const mean = rate.add(gap)
    if (mean !== undefined) return mean
  }
  return undefined
}

test('sixty frames give a mean', () => {
  assert.equal(first(Array(59).fill(17)), undefined)
  assert.equal(first(Array(60).fill(17)), 17)
})

test('very slow frames are judged after three seconds', () => {
  assert.equal(first(Array(12).fill(250)), 250)
  assert.equal(first(Array(11).fill(250)), undefined)
})

test('a page that slept is not a slow frame', () => {
  assert.equal(first([20_000, ...Array(60).fill(17)]), 17)
})
