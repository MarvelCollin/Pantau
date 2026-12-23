import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advance, offsetLabel, positionOf, timeOf, useTimeline, type Track } from './timeline.ts'

const track: Track = { label: 'Rain', times: [0, 600, 1200], rest: 2, smooth: false, stepsPerSecond: 2, credit: '' }

test('a track without a chosen moment rests, and positions stay inside it', () => {
  assert.equal(positionOf(track, undefined), 2)
  assert.equal(positionOf(track, 9), 2)
  assert.equal(positionOf(track, -4), 0)
})

test('time is read between two frames and playback stops at the end', () => {
  assert.equal(timeOf(track, 0.5), 300)
  assert.equal(timeOf(track, 2), 1200)
  assert.equal(advance(track, 0, 0.5), 1)
  assert.equal(advance(track, 1.5, 5), 2)
})

test('offsets read like speech', () => {
  assert.equal(offsetLabel(0), 'now')
  assert.equal(offsetLabel(-40), '40 min ago')
  assert.equal(offsetLabel(180), 'in 3 h')
})

test('removing the shown track hands over to the other one and a refresh keeps the choice', () => {
  const { setTrack, seek, play } = useTimeline.getState()
  setTrack('weather', track)
  setTrack('smoke', track)
  assert.equal(useTimeline.getState().active, 'smoke')
  seek('smoke', 1)
  play('smoke')
  setTrack('weather', { ...track })
  assert.equal(useTimeline.getState().active, 'smoke')
  assert.equal(useTimeline.getState().playing, true)
  setTrack('smoke', null)
  assert.equal(useTimeline.getState().active, 'weather')
  assert.equal(useTimeline.getState().playing, false)
  assert.equal(useTimeline.getState().positions.smoke, undefined)
})

test('a new forecast keeps the hour the user chose, not its place in the row', () => {
  const { setTrack, seek } = useTimeline.getState()
  const smoke = { ...track, smooth: true }
  setTrack('smoke', smoke)
  seek('smoke', 1.5)
  setTrack('smoke', { ...smoke, times: [600, 1200, 1800] })
  assert.equal(useTimeline.getState().positions.smoke, 0.5)
  setTrack('smoke', { ...smoke, times: [1800, 2400] })
  assert.equal(useTimeline.getState().positions.smoke, 0)
  setTrack('smoke', null)
})
