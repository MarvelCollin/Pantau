import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowGroundMetres } from './lowGround.ts'

test('many missing height tiles are asked for once, not on every frame', async () => {
  let asked = 0
  const real = globalThis.fetch
  globalThis.fetch = (async () => {
    asked++
    return new Response(null, { status: 404 })
  }) as typeof fetch
  for (let frame = 0; frame < 20; frame++) {
    for (let i = 0; i < 60; i++) assert.equal(lowGroundMetres('https://x/{z}/{x}/{y}', -170 + (i % 12) * 28.1, -60 + Math.floor(i / 12) * 24), 0)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  globalThis.fetch = real
  assert.ok(asked >= 30 && asked <= 40, `${asked} requests`)
})
