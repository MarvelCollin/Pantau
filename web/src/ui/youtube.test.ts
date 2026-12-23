import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playStateFrom, withEvents } from './youtube.ts'

test('a camera is live only once the player says it plays', () => {
  assert.equal(playStateFrom('{"event":"onReady","info":null}'), 'ready')
  assert.equal(playStateFrom('{"event":"infoDelivery","info":{"playerState":-1,"videoData":{"errorCode":null}}}'), undefined)
  assert.equal(playStateFrom('{"event":"onStateChange","info":3}'), undefined)
  assert.equal(playStateFrom('{"event":"onStateChange","info":1}'), 'playing')
  assert.equal(playStateFrom('{"event":"initialDelivery","info":{"playerState":1}}'), 'playing')
})

test('an error or the end of the stream is no picture', () => {
  assert.equal(playStateFrom('{"event":"onError","info":150}'), 'failed')
  assert.equal(playStateFrom('{"event":"initialDelivery","info":{"playerState":-1,"videoData":{"errorCode":"auth"}}}'), 'failed')
  assert.equal(playStateFrom('{"event":"onStateChange","info":0}'), 'failed')
})

test('other messages are ignored', () => {
  assert.equal(playStateFrom({ event: 'onError' }), undefined)
  assert.equal(playStateFrom('hello'), undefined)
  assert.equal(playStateFrom('null'), undefined)
})

test('the address asks the player for its events', () => {
  assert.equal(withEvents('https://www.youtube-nocookie.com/embed/a?autoplay=1', 'https://marvelcollin.com'), 'https://www.youtube-nocookie.com/embed/a?autoplay=1&enablejsapi=1&origin=https%3A%2F%2Fmarvelcollin.com')
})
