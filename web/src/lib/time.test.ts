import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockAt, zoneAt } from './time.ts'

const places: [string, number, number, string][] = [
  ['Jakarta', 106.83, -6.2, 'WIB'],
  ['Banyuwangi', 114.36, -8.21, 'WIB'],
  ['Denpasar', 115.22, -8.65, 'WITA'],
  ['Kupang', 123.6, -10.17, 'WITA'],
  ['Pontianak', 109.33, -0.03, 'WIB'],
  ['Palangka Raya', 113.92, -2.21, 'WIB'],
  ['Muara Teweh', 114.89, -0.95, 'WIB'],
  ['Banjarmasin', 114.59, -3.32, 'WITA'],
  ['Samarinda', 117.15, -0.5, 'WITA'],
  ['Tarakan', 117.59, 3.3, 'WITA'],
  ['Makassar', 119.43, -5.14, 'WITA'],
  ['Manado', 124.84, 1.47, 'WITA'],
  ['Ternate', 127.38, 0.79, 'WIT'],
  ['Ambon', 128.18, -3.7, 'WIT'],
  ['Jayapura', 140.72, -2.53, 'WIT'],
  ['Merauke', 140.4, -8.49, 'WIT'],
  ['Surabaya', 112.75, -7.25, 'WIB'],
  ['Dili', 125.57, -8.56, 'WIT'],
  ['Atambua', 124.89, -9.11, 'WITA'],
  ['Alor', 124.57, -8.22, 'WITA'],
]

for (const [name, lon, lat, zone] of places) test(`${name} is in ${zone}`, () => assert.equal(zoneAt(lon, lat), zone))

test('clock shows local time with its zone', () => {
  assert.equal(clockAt(Date.UTC(2026, 0, 1, 0, 0), 'WIT'), '09:00 WIT')
})
