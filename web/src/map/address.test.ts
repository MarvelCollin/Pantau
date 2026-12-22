import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readAddress, writeAddress } from './address.ts'

test('a flat view survives the address bar', () => {
  const text = writeAddress({ center: [117.98, -2.51], zoom: 3.86, bearing: 0, pitch: 0 })
  assert.equal(text, '#view=3.86/-2.51/117.98')
  assert.deepEqual(readAddress(text), { center: [117.98, -2.51], zoom: 3.86, bearing: 0, pitch: 0 })
})

test('a tilted view keeps its angle', () => {
  const text = writeAddress({ center: [104.12345, 1.5], zoom: 10.4, bearing: -176.1, pitch: 68 })
  assert.deepEqual(readAddress(text), { center: [104.1235, 1.5], zoom: 10.4, bearing: -176, pitch: 68 })
})

test('a broken address is ignored', () => {
  assert.equal(readAddress(''), null)
  assert.equal(readAddress('#view=3/99/100'), null)
  assert.equal(readAddress('#view=abc'), null)
})
