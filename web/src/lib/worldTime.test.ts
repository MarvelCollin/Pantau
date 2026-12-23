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

test('airports across one country keep their own clock', () => {
  const at = (country: string, lon: number, lat: number) => clockThere(time, { country, lon, lat }, 'Asia/Jakarta')
  assert.equal(at('AU', 141.47, -32), '10:03')
  assert.equal(at('AU', 153.56, -28.83), '10:33')
  assert.equal(at('AU', 153.5, -28.16), '09:33')
  assert.equal(at('US', -118.4, 33.9), '15:33')
  assert.equal(at('US', -73.8, 40.6), '18:33')
  assert.equal(at('US', -157.9, 21.3), '13:33')
  assert.equal(at('RU', 37.4, 55.9), '02:33')
  assert.equal(at('RU', 132.1, 43.4), '09:33')
})

test('more countries are known, by code and by name', () => {
  const at = (country: string) => clockThere(time, { country, lon: 0, lat: 0 }, 'Asia/Jakarta')
  assert.deepEqual(['NP', 'KE', 'UZ', 'CH', 'SB'].map(at), ['05:18', '02:33', '04:33', '00:33', '10:33'])
  assert.deepEqual(['Singapore', 'Hong Kong', 'Saudi Arabia', 'Turkey', 'Vietnam', 'Atlantis'].map(at), ['07:33', '07:33', '02:33', '02:33', undefined, undefined])
  assert.equal(clockThere(time, { country: 'Australia', lon: 151.18, lat: -33.95 }, 'Asia/Jakarta'), '10:33')
  assert.equal(at('CX'), undefined)
})
