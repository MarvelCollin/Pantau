import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nearFirst } from './nearFirst.ts'

const camera = (id: string, lon: number, lat: number, online = true, source = 'Bina Marga') => ({ id, lon, lat, online, source })

test('working cameras in Indonesia come first, the closest on top', () => {
  const cameras = [camera('singapore', 103.8, 1.3, true, 'LTA Singapore'), camera('dead', 110.4, -7.8, false), camera('bandung', 107.6, -6.9), camera('jogja', 110.4, -7.8)]
  const listed = nearFirst([{ id: 'unknown' }, ...cameras.map(({ id }) => ({ id }))], cameras, [110.3, -7.7])
  assert.deepEqual(listed.map((c) => c.id), ['jogja', 'bandung', 'singapore', 'dead', 'unknown'])
})
