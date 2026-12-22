import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isRaining, rainWord } from './rainWord.ts'

const hours = (...rain: number[]) => rain.map((r, i) => ({ t: `2026-01-01T${String(6 + i).padStart(2, '0')}:00`, rain: r }))

test('rain that falls now is never told as rain that comes later', () => {
  assert.match(rainWord(hours(30, 10, 60, 70), true), /^It is raining now, and more is likely from about 08:00/)
  assert.match(rainWord(hours(80, 70, 60, 20), true), /^It is raining now, and more is likely until about 09:00/)
  assert.match(rainWord(hours(80, 20, 10), true), /not likely/)
})

test('dry weather keeps the forecast words', () => {
  assert.equal(rainWord(hours(10, 60), false), 'Rain is likely from about 07:00.')
  assert.equal(rainWord(hours(60, 60), false), 'Rain is likely within the hour.')
  assert.equal(rainWord(hours(5, 5), false), 'Rain is unlikely in the next 12 hours.')
})

test('drops or a rain code count as rain', () => {
  assert.equal(isRaining({ precipitation: 0.4, weather_code: 3 }), true)
  assert.equal(isRaining({ precipitation: 0, weather_code: 80 }), true)
  assert.equal(isRaining({ precipitation: 0, weather_code: 3 }), false)
})
