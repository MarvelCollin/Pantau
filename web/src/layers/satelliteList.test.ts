import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { OMMJsonObject } from 'satellite.js'
import { satelliteName, tidySatellites } from './satelliteList.ts'

const orbit = (id: number, name: string, over: Partial<Record<string, unknown>> = {}) =>
  ({ NORAD_CAT_ID: id, OBJECT_NAME: name, MEAN_MOTION: 15.49, INCLINATION: 51.63, RA_OF_ASC_NODE: 120, ...over }) as unknown as OMMJsonObject

test('modules docked to a station, rocket bodies and repeats are left out', () => {
  const kept = tidySatellites([
    orbit(25544, 'ISS (ZARYA)'),
    orbit(49044, 'ISS (NAUKA)'),
    orbit(25544, 'ISS (ZARYA)'),
    orbit(20580, 'HST', { MEAN_MOTION: 15.2, INCLINATION: 28.5 }),
    orbit(1, 'CZ-4B R/B', { MEAN_MOTION: 14.2, INCLINATION: 98 }),
  ])
  assert.deepEqual(kept.map(satelliteName), ['International Space Station', 'Hubble Space Telescope'])
})
