import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isTsunamiRisk } from './facts.ts'

test('any wording that speaks of a tsunami is a warning', () => {
  for (const tsunami of ['Tsunami possible, follow BMKG and local authorities', 'Gempa ini berpotensi TSUNAMI', 'Potensi tsunami untuk diteruskan pada masyarakat', 'Peringatan dini tsunami untuk wilayah NTT']) assert.equal(isTsunamiRisk({ tsunami }), true, tsunami)
})

test('a denied or ended tsunami is not a warning', () => {
  for (const tsunami of ['No tsunami threat', 'Tidak berpotensi tsunami', 'Peringatan dini tsunami telah berakhir', 'Felt by people, shared by BMKG as information', undefined]) assert.equal(isTsunamiRisk({ tsunami }), false, tsunami)
})

test('the answer of the server goes before the wording', () => {
  assert.equal(isTsunamiRisk({ tsunami: 'Unknown words', tsunamiRisk: true }), true)
  assert.equal(isTsunamiRisk({ tsunami: 'Berpotensi tsunami', tsunamiRisk: false }), false)
})

test('the USGS flag is a warning only while BMKG is silent', () => {
  const quake = { tsunami: 'Tsunami flag raised by USGS' }
  assert.equal(isTsunamiRisk(quake), false)
  assert.equal(isTsunamiRisk(quake, true), true)
})
