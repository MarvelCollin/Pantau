import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oceanAt } from './ocean.ts'

const places: [string, number, number, string][] = [
  ['the middle of Asia', 87.4, 47, 'East Asia'],
  ['Almaty', 76.9, 43.2, 'Central Asia'],
  ['Sardinia', 8.6, 39.1, 'Southern Europe'],
  ['South Africa', 27.4, -28.3, 'Southern Africa'],
  ['Beijing', 116.4, 39.9, 'East Asia'],
  ['Moscow', 37.6, 55.8, 'Russia'],
  ['Paris', 2.35, 48.9, 'Western Europe'],
  ['Nairobi', 36.8, -1.3, 'East Africa'],
  ['the Persian Gulf', 51, 27, 'the Persian Gulf'],
  ['Hawaii waters', -160, 25, 'the North Pacific'],
  ['off Peru', -90, -15, 'the South Pacific'],
  ['the mid Atlantic', -40, 30, 'the North Atlantic'],
  ['off Namibia', 0, -25, 'the South Atlantic'],
  ['west of Perth', 95, -30, 'the Indian Ocean'],
  ['Brazil', -50, -10, 'South America'],
  ['the edge of the map', 180, -40, 'the South Pacific'],
  ['past the date line', 190, 0.5, 'the North Pacific'],
  ['the pole', 0, -90, 'Antarctica'],
]

for (const [name, lon, lat, expected] of places) test(`a satellite over ${name} is over ${expected}`, () => assert.equal(oceanAt(lon, lat), expected))
