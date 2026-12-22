import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editDistance, matchScore } from './match.ts'

test('exact beats prefix beats typo beats nothing', () => {
  const exact = matchScore('merapi', 'Merapi')
  const prefix = matchScore('mera', 'Merapi')
  const typo = matchScore('mearpi', 'Merapi')
  assert.ok(exact > prefix && prefix > typo && typo > 0)
  assert.equal(matchScore('jakarta', 'Surabaya'), 0)
})

test('short words must match as typed', () => {
  assert.equal(matchScore('bal', 'Bandung'), 0)
  assert.equal(matchScore('ga', 'Bandara Garuda') > 0, true)
})

test('every typed word has to be found', () => {
  assert.ok(matchScore('banda aceh', 'Banda Aceh') === 100)
  assert.equal(matchScore('banda merapi', 'Banda Aceh'), 0)
  assert.ok(matchScore('aceh banda', 'Banda Aceh') > 80)
})

test('swapped letters count as one mistake', () => {
  assert.equal(editDistance('mearpi', 'merapi', 2), 1)
})
