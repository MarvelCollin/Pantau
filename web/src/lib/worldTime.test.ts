import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockThere } from './worldTime.ts'

const time = Date.UTC(2026, 0, 1, 23, 33)

test('an arrival abroad is also told in the time of that airport', () => {
  assert.equal(clockThere(time, { country: 'SG', lon: 103.99, lat: 1.36 }, 'Asia/Jakarta'), '07:33')
  assert.equal(clockThere(time, { country: 'AU', lon: 115.97, lat: -31.94 }, 'Asia/Jakarta'), '07:33')
  assert.equal(clockThere(time, { country: 'MM', lon: 96.13, lat: 16.9 }, 'Asia/Jakarta'), '06:03')
})

test('nothing extra when the clocks agree, the airport is home or the country is unknown', () => {
  assert.equal(clockThere(time, { country: 'TH', lon: 100.75, lat: 13.69 }, 'Asia/Jakarta'), undefined)
  assert.equal(clockThere(time, { country: 'ID', lon: 115.17, lat: -8.75 }, 'Asia/Jakarta'), undefined)
  assert.equal(clockThere(time, { country: 'XX', lon: 0, lat: 0 }, 'Asia/Jakarta'), undefined)
})
