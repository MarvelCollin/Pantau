import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pace } from './pace.ts'

function run(pace: Pace, gaps: number[], pushes: number) {
  let now = 0
  for (let i = 0; i < pushes; i++) {
    pace.pushed(now)
    for (const gap of gaps) pace.frame((now += gap))
  }
  return now
}

test('a fast device never waits between pushes', () => {
  const pace = new Pace()
  const now = run(pace, [17, 24, 17, 17, 17, 17], 10)
  assert.equal(pace.left(now), 0)
  assert.equal(pace.rest, 0)
})

test('a push that stalls the page earns a rest several times as long', () => {
  const pace = new Pace()
  run(pace, [17, 100, 40, 17, 17, 17], 12)
  assert.ok(pace.rest > 300 && pace.rest <= 700, String(pace.rest))
  pace.pushed(9000)
  assert.equal(pace.left(9000, 150), 150)
})

test('a page that is slow without pushes is not held back', () => {
  const pace = new Pace()
  run(pace, [50, 52, 50, 50, 51, 50], 12)
  assert.equal(pace.rest, 0)
})

test('the rest ends once pushes are cheap again', () => {
  const pace = new Pace()
  run(pace, [17, 150, 17, 17, 17, 17], 12)
  assert.ok(pace.rest > 0)
  run(pace, [17, 17, 17, 17, 17, 17], 12)
  assert.equal(pace.rest, 0)
})
