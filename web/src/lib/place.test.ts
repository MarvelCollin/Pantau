import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countryName, distancesIn, feltGroups, isIndonesia, plainPlace, lowerSeaLand } from './place.ts'

test('compass codes and official prefixes become plain words', () => {
  assert.equal(plainPlace('123 km WSW of Gorontalo, Indonesia'), '123 km west-south-west of Gorontalo, Indonesia')
  assert.equal(plainPlace('Provinsi Jawa Timur'), 'Jawa Timur')
  assert.equal(plainPlace('Daerah Tingkat I Nusa Tenggara Timur'), 'Nusa Tenggara Timur')
  assert.equal(plainPlace(undefined), '')
})

test('country codes become names and Indonesia is known both ways', () => {
  assert.equal(countryName('PH'), 'Philippines')
  assert.equal(countryName('Japan'), 'Japan')
  assert.ok(isIndonesia('ID') && isIndonesia('Indonesia') && !isIndonesia('SG'))
})

test('felt reports are grouped by strength, strongest first', () => {
  const groups = feltGroups('IV-V Saburaijua, IV Kab. Sumba Timur, III-IV Kota Bima, II - III Liwa')
  assert.deepEqual(groups.map((g) => [g.scale, g.places]), [['IV to V', ['Saburaijua']], ['IV', ['Sumba Timur']], ['III to IV', ['Kota Bima']], ['II to III', ['Liwa']]])
  assert.equal(groups[0].words, 'Felt by many, some people woke up')
  assert.deepEqual(feltGroups('Dirasakan di Padang'), [])
})

test('advice distances are read once each', () => {
  assert.deepEqual(distancesIn('sejauh 13 km, 500 meter, hingga jarak 17 km, radius 5 Km, 5 km'), [5, 13, 17])
})

test('sea and land lose their capital inside a sentence, names keep it', () => {
  assert.equal(lowerSeaLand('At sea, 80 km south of Pacitan'), 'at sea, 80 km south of Pacitan')
  assert.equal(lowerSeaLand('Riau'), 'Riau')
})
