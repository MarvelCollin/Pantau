import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FREE_AREA, PORT_WATERS, SHIP_KEEP_MS, shipsUrl, toFleet, toShip, type VesselFeature } from './ships.js'

const now = Date.parse('2026-12-23T01:20:00Z')

function vessel(properties: Record<string, unknown> = {}, coordinates: unknown[] = [112.719255, -7.206095]): VesselFeature {
  return { geometry: { coordinates }, properties: { mmsi: 525000111, source: 'station:ed25519:abc', seen: '2026-12-23T01:19:00Z', ...properties } }
}

test('a vessel keeps its facts and a name without double spaces', () => {
  const ship = toShip(vessel({ name: 'KM SARANA  ANUGRAH ', sog: 7.4, cog: 33.9, heading: 35, nav_status: 0, type: 70, destination: 'SURABAYA', callsign: 'YBMA' }), now)
  assert.deepEqual(ship, {
    mmsi: 525000111,
    name: 'KM SARANA ANUGRAH',
    lat: -7.20609,
    lon: 112.71926,
    speed: 7.4,
    course: 33.9,
    heading: 35,
    sog: 7.4,
    cog: 33.9,
    status: 0,
    shipType: 70,
    destination: 'SURABAYA',
    callsign: 'YBMA',
    fixAt: Date.parse('2026-12-23T01:19:00Z'),
    time: Date.parse('2026-12-23T01:19:00Z'),
  })
})

test('missing and "not available" values become null and zero stays zero', () => {
  const bare = toShip(vessel(), now)
  assert.deepEqual([bare?.speed, bare?.course, bare?.heading, bare?.status, bare?.shipType], [null, null, null, undefined, undefined])
  const unknown = toShip(vessel({ sog: 102.3, cog: 360, heading: 511, nav_status: 15, type: 0 }), now)
  assert.deepEqual([unknown?.speed, unknown?.course, unknown?.heading, unknown?.status, unknown?.shipType], [null, null, null, undefined, undefined])
  const still = toShip(vessel({ sog: 0, cog: 0, heading: 0 }), now)
  assert.deepEqual([still?.speed, still?.course, still?.heading], [0, 0, 0])
})

test('only suppliers whose data may be passed on are kept', () => {
  for (const source of ['aishub', 'aisstream', 'aishub:1', undefined]) assert.equal(toShip(vessel({ source }), now), null)
  for (const source of ['udp', 'mmsi:1', 'station:x']) assert.ok(toShip(vessel({ source }), now))
})

test('impossible positions, unknown times and old reports are rejected', () => {
  for (const at of [[112, 91], [181, 0], [0, 0], [], [null, null]]) assert.equal(toShip(vessel({}, at), now), null)
  for (const seen of [undefined, 'soon', new Date(now - SHIP_KEEP_MS - 1000).toISOString()]) assert.equal(toShip(vessel({ seen }), now), null)
  assert.equal(toShip(vessel({ mmsi: 0 }), now), null)
  assert.equal(toShip({ geometry: null, properties: null }, now), null)
  assert.equal(toShip(vessel({ seen: new Date(now + 60_000).toISOString() }), now)?.fixAt, now)
})

test('a ship in two boxes appears once with its newest report, newest ship first', () => {
  const fleet = toFleet([vessel({ sog: 9 }), vessel({ sog: 4, seen: '2026-12-23T01:10:00Z' }), vessel({ mmsi: 2, seen: '2026-12-23T01:19:30Z' })], now)
  assert.deepEqual(fleet.map((s) => [s.mmsi, s.speed]), [[2, null], [525000111, 9]])
})

test('all waters together fit the free area and every box is well formed', () => {
  const area = PORT_WATERS.reduce((sum, [south, west, north, east]) => {
    assert.ok(south < north && west < east)
    return sum + (north - south) * (east - west)
  }, 0)
  assert.ok(area <= FREE_AREA, `${area}`)
  assert.equal(new URL(shipsUrl()).searchParams.getAll('bbox').length, PORT_WATERS.length)
})
