import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orAfter } from './orAfter.ts'

const later = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))
const never = () => new Promise<string>(() => undefined)
const signal = new AbortController().signal

test('a quick first answer never starts the second source', async () => {
  let asked = 0
  assert.equal(await orAfter(later(5, 'first'), () => (asked++, later(1, 'second')), 30, signal), 'first')
  await later(50, 0)
  assert.equal(asked, 0)
})

test('a silent first source is overtaken by the second', async () => {
  assert.equal(await orAfter(never(), () => later(5, 'second'), 20, signal), 'second')
})

test('a failed first source starts the second at once', async () => {
  assert.equal(await orAfter(Promise.reject(new Error('down')), () => later(5, 'second'), 5000, signal), 'second')
})

test('a slow first answer still counts when the second fails', async () => {
  assert.equal(await orAfter(later(40, 'first'), () => Promise.reject(new Error('down')), 10, signal), 'first')
})

test('it fails only when both fail, and an abort starts nothing', async () => {
  await assert.rejects(orAfter(Promise.reject(new Error('a')), () => Promise.reject(new Error('b')), 10, signal), /b/)
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(orAfter(Promise.reject(new Error('a')), () => later(1, 'x'), 10, stop.signal), /a/)
})
