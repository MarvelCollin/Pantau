import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ServerClock } from './clock.ts'

test('without an answer the device clock is used', () => {
  assert.equal(new ServerClock().now(5000), 5000)
})

test('a cached first answer is corrected as soon as a fresh one arrives', () => {
  const clock = new ServerClock()
  clock.observe(1_000_000 - 28_000, 1_000_000)
  assert.equal(clock.now(1_000_000), 1_000_000 - 28_000)
  clock.anchor(1_002_000, 1_002_000)
  assert.equal(clock.now(1_002_000), 1_002_000)
})

test('later cached answers do not pull an anchored clock back', () => {
  const clock = new ServerClock()
  clock.anchor(1_000_000, 1_060_000)
  for (let i = 0; i < 40; i++) clock.observe(1_000_000 + i * 20_000 - 30_000, 1_060_000 + i * 20_000)
  assert.equal(clock.now(1_860_000), 1_800_000)
})

test('small corrections are spread out and never run time backwards', () => {
  const clock = new ServerClock()
  clock.observe(0, 1000)
  clock.now(1000)
  clock.observe(1000, 1100)
  let last = clock.now(1100)
  for (let t = 1116; t < 40_000; t += 16) {
    const next = clock.now(t)
    assert.ok(next > last && next - last < 18)
    last = next
  }
  assert.equal(Math.round(clock.now(40_000)), 39_900)
})

test('after the first minute a middling error is walked off, not jumped', () => {
  const clock = new ServerClock()
  clock.observe(0, 10_000)
  clock.now(10_000)
  clock.now(100_000)
  clock.observe(99_000, 100_100)
  assert.ok(clock.now(100_116) - 90_100 < 40)
})
