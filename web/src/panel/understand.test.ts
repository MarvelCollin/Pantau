import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layers, type LayerId } from '../layers/registry.ts'
import { layerScores, meaningful, placeScore, routeEnds, splitTopic, spokenFlight, topicNames, topicOf } from './understand.ts'

const labels = Object.fromEntries(layers.map((l) => [l.id, l.label])) as Record<LayerId, string>
const shown = (q: string) => layerScores(q, labels).map(([id]) => id)

test('a topic is known in the plural, in the singular and in Indonesian', () => {
  const words: Partial<Record<LayerId, string[]>> = {
    quakes: ['earthquakes', 'earthquake', 'gempa'],
    volcanoes: ['volcanoes', 'volcano', 'gunung'],
    flights: ['flights', 'planes', 'pesawat'],
    ships: ['ships', 'ferries', 'kapal'],
    reports: ['floods', 'flood', 'banjir'],
    cameras: ['cameras', 'cctv'],
  }
  for (const [id, list] of Object.entries(words)) for (const word of list) assert.equal(topicOf(word), id, word)
})

test('a topic is told apart from the name beside it', () => {
  assert.deepEqual(splitTopic('flights from singapore'), { layer: 'flights', rest: 'singapore' })
  assert.deepEqual(splitTopic('pesawat dari Surabaya besok'), { layer: 'flights', rest: 'surabaya' })
  assert.deepEqual(splitTopic('merapi erupsi'), { layer: 'volcanoes', rest: 'merapi' })
  assert.deepEqual(splitTopic('gempa cianjur'), { layer: 'quakes', rest: 'cianjur' })
})

test('the start of a longer topic is not that topic', () => {
  for (const word of ['banda', 'tanah', 'kabut', '']) assert.equal(topicOf(word), undefined, word)
  assert.deepEqual(splitTopic('tanah abang'), { layer: undefined, rest: 'tanah abang' })
})

test('a layer that is one letter off is left out when another one fits', () => {
  assert.deepEqual(shown('hujan'), ['weather'])
  assert.deepEqual(shown('hutan'), ['karhutla'])
  assert.deepEqual(shown('gempaa'), ['quakes'])
})

test('a place is found with the kind of place in front of it', () => {
  for (const q of ['kota bandung', 'Kab. Bandung', 'Bandung']) assert.equal(placeScore(q, ['Bandung']), 100, q)
  assert.equal(placeScore('Kota Tua', ['Kota Tua']), 100)
})

test('a route is read with a word, a dash or nothing between its ends', () => {
  assert.deepEqual(routeEnds('pesawat dari surabaya ke jakarta besok'), [{ from: 'surabaya', to: 'jakarta', sure: true }])
  for (const q of ['jakarta - bali', 'jakarta-bali', 'flights jakarta bali']) assert.deepEqual(routeEnds(q), [{ from: 'jakarta', to: 'bali', sure: false }], q)
  assert.equal(routeEnds('banda aceh jakarta').length, 2)
  assert.deepEqual(routeEnds('jakarta'), [])
})

test('an airline name and a number make a flight number', () => {
  assert.deepEqual(spokenFlight('garuda 404'), ['GA 404'])
  assert.deepEqual(spokenFlight('Singapore Airlines 335'), ['SQ 335'])
  assert.deepEqual(spokenFlight('pesawat lion air 562')[0], 'JT 562')
  assert.deepEqual(spokenFlight('flight ga 404'), ['GA 404'])
  for (const q of ['gempa 5.2', 'jakarta 2', '404', 'garuda', '']) assert.deepEqual(spokenFlight(q), [], q)
})

test('the names the results use can be typed back', () => {
  for (const [id, name] of Object.entries(topicNames)) assert.equal(topicOf(meaningful(name).join(' ')), id, name)
})
