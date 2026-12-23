import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AircraftBook, cityName, movesAlong, planeShape, stillText, type Flight } from './aircraft.ts'

const flight = (over: Partial<Flight> = {}): Flight => ({ hex: '8a0001', lat: -6, lon: 107, altFt: 30000, ground: false, military: false, seen: 0, speedKt: 450, track: 90, ...over })

test('an older fix never replaces a newer one', () => {
  const book = new AircraftBook()
  book.ingest({ fetchedAt: 100_000, items: [flight({ fixAt: 99_000, lon: 108 })] }, 100_000)
  book.ingest({ fetchedAt: 110_000, items: [flight({ fixAt: 60_000, lon: 107 })] }, 110_000)
  assert.equal(book.get('8a0001')?.flight.lon, 108)
})

test('fix time falls back to the seconds since it was seen', () => {
  const book = new AircraftBook()
  book.ingest({ fetchedAt: 100_000, items: [flight({ seen: 12 })] }, 100_000)
  assert.equal(book.get('8a0001')?.at, 88_000)
})

test('a plane missing from one poll stays, then drops from the map but keeps its last state', () => {
  const book = new AircraftBook()
  book.ingest({ fetchedAt: 0, items: [flight({ fixAt: 0 })] }, 0)
  book.ingest({ fetchedAt: 45_000, items: [] }, 45_000)
  assert.equal(book.live(45_000).length, 1)
  assert.equal(book.live(120_000).length, 0)
  assert.equal(book.isLost(book.get('8a0001')!, 120_000), true)
})

test('the same envelope is counted once', () => {
  const book = new AircraftBook()
  const envelope = { fetchedAt: 0, items: [flight({ fixAt: 0 })] }
  book.ingest(envelope, 0)
  book.ingest(envelope, 60_000)
  assert.equal(book.version, 1)
  assert.equal(book.get('8a0001')?.heard, 0)
})

test('shapes follow type, category and a missing track', () => {
  assert.equal(planeShape({ type: 'AT76', category: 'A2', track: 10 }), 'prop')
  assert.equal(planeShape({ type: 'B77W', category: 'A5', track: 10 }), 'heavy')
  assert.equal(planeShape({ type: 'B738', category: 'A3', track: 10 }), 'jet')
  assert.equal(planeShape({ type: 'B06', category: 'A7', track: 10 }), 'heli')
  assert.equal(planeShape({ type: 'C172', category: 'A1', track: 10 }), 'light')
  assert.equal(planeShape({ type: 'B738', track: null }), 'dot')
})

test('a plane on the ground moves when it is faster than a slow walk', () => {
  assert.equal(movesAlong({ ground: true, speedKt: 15, track: 90 }), true)
  assert.equal(movesAlong({ ground: true, speedKt: 3, track: 90 }), false)
  assert.equal(movesAlong({ ground: false, speedKt: 2, track: 90 }), true)
  assert.equal(movesAlong({ ground: true, speedKt: 15, track: null }), false)
})

test('zero knots is a real speed, a missing speed says nothing', () => {
  assert.equal(stillText({ ground: false, speedKt: 0, type: 'B06', category: 'A7' }), 'Hovering')
  assert.equal(stillText({ ground: false, speedKt: 0, type: 'C172' }), 'Not moving')
  assert.equal(stillText({ ground: true, speedKt: 0, type: 'B738' }), 'Standing on the ground')
  assert.equal(stillText({ ground: false, speedKt: undefined, type: 'B06' }), undefined)
  assert.equal(stillText({ ground: false, speedKt: 90, type: 'B06' }), undefined)
})

test('city names drop the island that follows them', () => {
  assert.equal(cityName('Denpasar-Bali Island'), 'Denpasar')
  assert.equal(cityName('Ujung Pandang-Celebes Island'), 'Makassar')
  assert.equal(cityName('Jakarta'), 'Jakarta')
})
