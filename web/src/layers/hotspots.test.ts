import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Karhutla, KarhutlaHotspot } from './karhutla'
import { industryOf, isFire, provinceFires } from './hotspots.ts'

const fire: KarhutlaHotspot = [-2, 113, 'h', 'n', 1, 0, 1]
const crater: KarhutlaHotspot = [-8.1, 112.9, 'h', 'n', 2, 0, 1, 'SMR']
const smelter: KarhutlaHotspot = [-2.576, 121.386, 'h', 'n', 3, 1, 9, null, 'Sorowako nickel smelter']

test('heat of a volcano or a smelter is not a fire', () => {
  assert.deepEqual([fire, crater, smelter].map(isFire), [true, false, false])
  assert.equal(industryOf(smelter), 'Sorowako nickel smelter')
  assert.equal(industryOf(crater), undefined)
})

test('a province with only smelter heat has no fires', () => {
  const data: Karhutla = { places: [['', '', '', 'Kalimantan Tengah'], ['', '', '', 'Sulawesi Selatan']], hotspots: [fire, crater, smelter, smelter] }
  assert.deepEqual(provinceFires(data).map((p) => [p.province, p.high]), [['Kalimantan Tengah', 1]])
})
