import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { RouteAirport } from './aircraft'
import { airportNote, groundText } from './airportList.ts'

const cgk: RouteAirport = { code: 'WIII', name: 'Soekarno-Hatta', city: 'Jakarta', country: 'ID', lat: -6.13, lon: 106.66 }
const dps: RouteAirport = { code: 'WADD', name: 'Ngurah Rai', city: 'Denpasar', country: 'ID', lat: -8.75, lon: 115.17 }
const route = { from: cgk, to: dps, stops: 0 }

test('a parked plane says where it stands', () => {
  assert.equal(groundText({ lat: -8.74, lon: 115.16, route }, 'WADD'), 'landed')
  assert.equal(groundText({ lat: -8.74, lon: 115.16, route }, 'WIII'), 'landed in Denpasar')
  assert.equal(groundText({ lat: -6.12, lon: 106.65, route }, 'WIII'), 'on the ground, has not left yet')
  assert.equal(groundText({ lat: -6.12, lon: 106.65, route }, 'WADD'), 'on the ground in Jakarta')
  assert.equal(groundText({ lat: 0, lon: 110, route }, 'WADD'), 'on the ground')
})

test('an empty list only claims an empty sky when the feed answered', () => {
  assert.match(airportNote(0, 0, 'ready'), /^No plane/)
  assert.match(airportNote(0, 0, 'loading'), /^Looking/)
  assert.match(airportNote(0, 0, undefined), /^Looking/)
  assert.match(airportNote(0, 0, 'error'), /cannot be loaded/)
  assert.equal(airportNote(2, 2, 'ready'), '2 planes in the air to or from here, 2 on the ground.')
  assert.equal(airportNote(0, 1, 'ready'), 'No plane in the air to or from here, 1 on the ground.')
})
