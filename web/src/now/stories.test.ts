import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Quake } from '../layers/quakes'
import type { Volcano } from '../layers/volcanoes'
import { headlineOf, latestQuake, pickStories, storiesFor, URGENT } from './stories.ts'

const now = 1_800_000_000_000
const quake = (over: Partial<Quake>): Quake => ({ id: 'q', source: 'BMKG', time: now - 3600_000, lat: 0, lon: 120, mag: 4, depthKm: 10, place: 'Laut Banda', ...over })
const volcano = (over: Partial<Volcano>): Volcano => ({ code: 'X', name: 'Semeru', regency: '', province: 'Jawa Timur', elevationM: 1, lat: 0, lon: 0, level: 1, vona: false, erupting: false, ...over })

test('a possible tsunami leads everything else', () => {
  const stories = pickStories({
    now,
    quakes: [quake({ id: 'a', mag: 6.8 }), quake({ id: 'b', mag: 7.1, tsunami: 'Tsunami possible' })],
    volcanoes: [volcano({ level: 4 })],
  })
  assert.equal(stories[0].id, 'b')
  assert.match(stories[0].title, /^Tsunami possible/)
})

test('"tidak berpotensi tsunami" is not a warning', () => {
  const [story] = pickStories({ now, quakes: [quake({ mag: 5.4, tsunami: 'Tidak berpotensi tsunami' })] })
  assert.equal(story.title, 'Laut Banda')
})

test('small, old and foreign quakes and calm volcanoes are no news', () => {
  const stories = pickStories({
    now,
    quakes: [quake({ mag: 3.1 }), quake({ mag: 6, time: now - 30 * 3600_000 }), quake({ mag: 7, source: 'USGS', lat: 36, lon: 140 })],
    volcanoes: [volcano({ level: 2 })],
    air: [],
    fires: [],
    reports: [],
  })
  assert.deepEqual(stories, [])
})

test('flood reports from one city become one story', () => {
  const report = (id: string, city: string, minutes: number) => ({ id, type: 'flood', lat: 0, lon: 0, time: now - minutes * 60_000, city, link: '' })
  const stories = pickStories({ now, reports: [report('1', 'Bekasi', 50), report('2', 'Bekasi', 10), report('3', 'Depok', 5)] })
  assert.equal(stories.length, 2)
  assert.equal(stories[0].title, 'Flood in Bekasi')
  assert.equal(stories[0].id, '2')
})

test('the quiet state falls back on the newest BMKG quake', () => {
  assert.equal(latestQuake([quake({ id: 'old', time: now - 9e6 }), quake({ id: 'new', time: now - 1e5 }), quake({ id: 'usgs', source: 'USGS', time: now })])?.id, 'new')
})

test('a quake that shook people hard stays above an erupting volcano all day', () => {
  const shaken = quake({ id: 'shaken', mag: 5.6, felt: 'V-VI Cianjur, III Bandung', time: now - 3 * 3600_000 })
  const semeru = volcano({ level: 3, erupting: true })
  assert.equal(pickStories({ now, quakes: [shaken], volcanoes: [semeru] })[0].id, 'shaken')
  assert.equal(pickStories({ now, quakes: [{ ...shaken, felt: 'III Bandung' }], volcanoes: [semeru] })[0].id, 'X')
})

test('a very large quake stays news for a week, without its old tsunami warning', () => {
  const [story] = pickStories({ now, quakes: [quake({ mag: 6.8, place: 'Laut Flores', time: now - 5 * 24 * 3600_000, tsunami: 'Tsunami possible' })] })
  assert.equal(story.title, 'Laut Flores')
})

test('many restless volcanoes do not push other news away', () => {
  const stories = pickStories({
    now,
    quakes: [quake({ mag: 5.1 })],
    volcanoes: ['A', 'B', 'C', 'D', 'E'].map((code) => volcano({ code, name: code, level: 2, erupting: true })),
  })
  assert.ok(stories.findIndex((s) => s.layer === 'quakes') < 3)
})

test('a chosen view keeps its own news and anything urgent', () => {
  const stories = pickStories({
    now,
    quakes: [quake({ id: 'q', mag: 5.6 })],
    volcanoes: [volcano({ code: 'AWA', level: 4 })],
    reports: [{ id: 'r', type: 'flood', lat: 0, lon: 0, time: now, city: 'Bekasi', link: '' }],
  })
  assert.deepEqual(storiesFor(stories, ['weather', 'reports']).map((s) => s.layer), ['volcanoes', 'reports'])
})

test('one station above the top of the scale is a broken sensor until a neighbour agrees', () => {
  const station = (id: string, ispu: number) => ({ id, city: 'Banjarmasin', province: 'Kalimantan Selatan', address: '', time: now, ispu, category: 'hazardous' as const, lat: 0, lon: 0 })
  assert.deepEqual(pickStories({ now, air: [station('a', 900)] }), [])
  assert.equal(pickStories({ now, air: [station('a', 900), station('b', 260)] })[0].id, 'a')
})

test('a big quake only USGS lists is news, one BMKG lists too is told once', () => {
  const usgs = quake({ id: 'u', source: 'USGS', mag: 7.8, time: now - 600_000 })
  assert.deepEqual(pickStories({ now, quakes: [usgs], officialDown: true }).map((s) => s.id), ['u'])
  assert.deepEqual(pickStories({ now, quakes: [usgs, quake({ id: 'b', mag: 7.6, time: now - 610_000 })] }).map((s) => s.id), ['b'])
  assert.deepEqual(pickStories({ now, quakes: [quake({ source: 'USGS', mag: 5.1 })] }), [])
})

test('a fresh major quake leads without a tsunami warning', () => {
  const [story] = pickStories({ now, quakes: [quake({ mag: 7.5, time: now - 600_000 })], volcanoes: [volcano({ level: 3, erupting: true })] })
  assert.equal(story.layer, 'quakes')
  assert.ok(story.weight >= URGENT)
})

test('a higher alert level leads a lower one that is erupting', () => {
  const stories = pickStories({ now, volcanoes: [volcano({ code: 'two', level: 2, erupting: true }), volcano({ code: 'three', level: 3 })] })
  assert.deepEqual(stories.map((s) => s.id), ['three', 'two'])
})

test('a big quake fades slowly and stays above a smaller, slightly fresher one', () => {
  const weigh = (mag: number, hours: number) => pickStories({ now, quakes: [quake({ mag, time: now - hours * 3600_000 })] })[0].weight
  assert.ok(weigh(7.5, 6.1) > weigh(6.5, 5.9))
  assert.ok(weigh(7, 5.9) - weigh(7, 6.1) < 2)
  assert.ok(weigh(7, 23.9) - weigh(7, 24.1) < 2)
})

test('an urgent quake says that it is one, a small one only its place', () => {
  const told = (over: Partial<Quake>) => pickStories({ now, quakes: [quake({ place: 'On land, 9 km south-west of Cianjur', ...over })] })[0].title
  assert.equal(told({ mag: 6.7 }), 'M 6.7 earthquake, 9 km south-west of Cianjur')
  assert.equal(told({ mag: 5.1 }), 'On land, 9 km south-west of Cianjur')
})

test('a warning that gets worse is a new warning', () => {
  const key = (over: Partial<Quake>) => pickStories({ now, quakes: [quake({ mag: 7.2, ...over })] })[0].key
  assert.notEqual(key({}), key({ tsunami: 'Tsunami possible' }))
  const plane = { hex: 'abc', lat: 0, lon: 0, altFt: 9000, ground: false, military: null, seen: 0 }
  const signal = (squawk: string) => pickStories({ now, emergencies: [{ ...plane, squawk }] })[0].key
  assert.notEqual(signal('7600'), signal('7500'))
})

test('a quake seen before its warning is a new warning, whoever raises it', () => {
  const before = quake({ id: 'a', mag: 7.4, tsunami: 'No tsunami threat' })
  const [seen] = pickStories({ now, quakes: [before] })
  assert.ok(seen.weight >= URGENT)
  for (const after of [{ ...before, tsunami: 'Peringatan dini tsunami untuk wilayah NTT' }, { ...before, tsunamiRisk: true }]) {
    const [warned] = pickStories({ now, quakes: [after] })
    assert.match(warned.title, /^Tsunami possible/)
    assert.notEqual(warned.key, seen.key)
  }
})

test('the USGS flag warns while BMKG is silent', () => {
  const flagged = quake({ id: 'u', source: 'USGS', mag: 7.3, lat: -8, lon: 122, tsunami: 'Tsunami flag raised by USGS' })
  assert.match(pickStories({ now, quakes: [flagged], officialDown: true })[0].title, /^Tsunami possible/)
  assert.doesNotMatch(pickStories({ now, quakes: [flagged] })[0].title, /^Tsunami possible/)
})

test('a quake that shook people hard stays news for a day, a damaging one for three', () => {
  const at = (felt: string, hours: number) => pickStories({ now, quakes: [quake({ mag: 4.8, felt, time: now - hours * 3600_000 })] }).length
  assert.deepEqual([at('IV Garut', 13), at('V Garut', 13), at('V Garut', 25), at('VI Garut', 25), at('VII Garut', 71), at('VI Garut', 73)], [0, 1, 0, 1, 1, 0])
})

test('the top story says in words what the number beside a small row says', () => {
  const [shaken] = pickStories({ now, quakes: [quake({ mag: 5.4 })] })
  assert.equal(headlineOf(shaken).title, 'M 5.4, Laut Banda')
  const station = { id: 's', city: 'PALEMBANG', province: 'SUMATERA SELATAN', address: '', time: now, ispu: 196, category: 'unhealthy' as const, lat: -3, lon: 104 }
  const [air] = pickStories({ now, air: [station] })
  assert.equal(headlineOf(air).title, 'Air is unhealthy in Palembang')
  assert.match(headlineOf(air).sub, /^ISPU 196, /)
})
