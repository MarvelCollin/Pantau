import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heldFont } from './fonts.ts'

const home = 'https://example.com/pantau/'
const far = 'https://tiles.openfreemap.org/fonts/'

test('letters of our own marks come from our own site', () => {
  assert.equal(heldFont(`${far}Noto%20Sans%20Bold/0-255.pbf`, home), `${home}fonts/noto-sans-bold/0-255.pbf`)
  assert.equal(heldFont(`${far}Noto Sans Italic/8192-8447.pbf`, home), `${home}fonts/noto-sans-italic/8192-8447.pbf`)
})

test('other letters and other files are left alone', () => {
  assert.equal(heldFont(`${far}Noto%20Sans%20Bold/3584-3839.pbf`, home), undefined)
  assert.equal(heldFont('https://tiles.openfreemap.org/planet/1/2/3.pbf', home), undefined)
})
