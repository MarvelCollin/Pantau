import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { joinBmkg, loadQuakes, tsunamiNote, type Quake } from './quakes.js'

const START = Date.parse('2026-12-23T03:00:00Z')

const bmkg = (sec: number, patch: object = {}) => ({
  DateTime: new Date(START + sec * 1000).toISOString(),
  Coordinates: '-8.00,120.00',
  Magnitude: '7.4',
  Kedalaman: '12 km',
  Wilayah: '40 km BaratLaut MAUMERE-SIKKA-NTT',
  Potensi: 'Tidak berpotensi tsunami',
  ...patch,
})

const usgs = (id: string, sec: number, lat = -8.05) => ({
  id,
  properties: { mag: 7.3, place: 'Flores Sea', time: START + sec * 1000, url: '', tsunami: 1, felt: null },
  geometry: { coordinates: [120.05, lat, 12] },
})

type Files = Record<'autogempa' | 'gempaterkini' | 'gempadirasakan' | 'usgs', object[] | null>

async function load(files: Files) {
  const fetchMock = mock.method(globalThis, 'fetch', async (input: string) => {
    const [, items] = Object.entries(files).find(([name]) => input.includes(name)) ?? []
    if (!items) return new Response('', { status: 404 })
    return Response.json(input.includes('usgs') ? { features: items } : { Infogempa: { gempa: items } })
  })
  try {
    return await loadQuakes()
  } finally {
    fetchMock.mock.restore()
  }
}

test('a tsunami warning stays when BMKG files fail, for a day', async () => {
  mock.timers.enable({ apis: ['Date'], now: START + 60_000 })
  try {
    const warned = bmkg(0, { Potensi: 'Berpotensi tsunami' })
    const world = [usgs('same', -3), usgs('other', -7200, 2)]
    const calm = [bmkg(-86_400, { Coordinates: '-2.00,128.00' })]
    const before = await load({ autogempa: [warned], gempaterkini: calm, gempadirasakan: calm, usgs: world })
    const flags = (loaded: Awaited<ReturnType<typeof load>>) => loaded.value.map((q) => [q.source, q.tsunamiRisk])
    assert.deepEqual(flags(before), [['BMKG', true], ['USGS', false], ['BMKG', false]])
    assert.deepEqual(before.meta.missing, [])

    for (const files of [
      { autogempa: null, gempaterkini: calm, gempadirasakan: calm, usgs: world },
      { autogempa: null, gempaterkini: null, gempadirasakan: null, usgs: world },
    ]) {
      mock.timers.setTime(Date.now() + 3 * 3600_000)
      const during = await load(files)
      assert.deepEqual(during.meta.missing, ['BMKG'])
      assert.deepEqual(flags(during), [['BMKG', true], ['USGS', true], ['BMKG', false]])
    }

    const dark = await load({ autogempa: null, gempaterkini: null, gempadirasakan: null, usgs: null })
    assert.deepEqual([dark.value[0].tsunamiRisk, dark.meta.stale, dark.meta.missing], [true, true, ['BMKG', 'USGS']])

    mock.timers.setTime(START + 40 * 3600_000)
    const later = await load({ autogempa: null, gempaterkini: null, gempadirasakan: null, usgs: world })
    assert.deepEqual(later.value.map((q) => q.source), ['USGS', 'USGS'])
    await assert.rejects(async () => {
      mock.timers.setTime(START + 80 * 3600_000)
      await load({ autogempa: null, gempaterkini: null, gempadirasakan: null, usgs: null })
    })
  } finally {
    mock.timers.reset()
  }
})

test('any BMKG text about a tsunami is a risk unless it says there is none or it is over', () => {
  for (const text of [
    'Berpotensi tsunami',
    'Gempa ini BERPOTENSI TSUNAMI',
    'Potensi tsunami untuk diteruskan pada masyarakat',
    'Peringatan dini tsunami untuk wilayah NTT',
    'Berpotensi tsunami, tidak perlu panik',
    'Peringatan dini tsunami belum berakhir',
    'Tidak menutup kemungkinan terjadi tsunami',
  ]) {
    const note = tsunamiNote(text)
    assert.equal(note.tsunamiRisk, true, text)
    assert.match(note.tsunami ?? '', /^Tsunami possible/, text)
  }
  assert.match(tsunamiNote('Peringatan dini tsunami untuk wilayah NTT').tsunami ?? '', /wilayah NTT/)
  for (const text of ['Tidak berpotensi tsunami', 'Gempa ini tidak  berpotensi\ntsunami', 'Tidak ada potensi tsunami', 'No tsunami threat'])
    assert.deepEqual(tsunamiNote(text), { tsunami: 'No tsunami threat', tsunamiRisk: false }, text)
  assert.deepEqual(tsunamiNote('Peringatan dini tsunami telah berakhir'), { tsunami: 'The tsunami warning has ended', tsunamiRisk: false })
  assert.deepEqual(tsunamiNote('Gempa ini dirasakan untuk diteruskan pada masyarakat').tsunamiRisk, false)
  assert.deepEqual(tsunamiNote(undefined), { tsunami: undefined, tsunamiRisk: false })
})

const quake = (id: string, sec: number, patch: Partial<Quake> = {}): Quake => ({ id, source: 'BMKG', time: sec * 1000, lat: -8, lon: 120, mag: 7.4, depthKm: 12, place: '', tsunamiRisk: false, ...patch })

test('a corrected quake is one quake with the newest numbers and the more serious text', () => {
  const joined = joinBmkg([
    [quake('new', 1002, { mag: 7.4, ...tsunamiNote('Tidak berpotensi tsunami') })],
    [quake('old', 1000, { mag: 7.2, lat: -8.1, shakemap: 's', ...tsunamiNote('Berpotensi tsunami') }), quake('far', 1010, { lat: -9 }), quake('late', 1070)],
    [quake('felt', 1000, { mag: 7.2, felt: 'V Maumere', ...tsunamiNote('Gempa ini dirasakan untuk diteruskan') })],
  ])
  assert.deepEqual(joined.map((q) => q.id), ['new', 'far', 'late'])
  const [q] = joined
  assert.deepEqual([q.mag, q.lat, q.felt, q.shakemap, q.tsunamiRisk], [7.4, -8, 'V Maumere', 's', true])
  assert.match(q.tsunami ?? '', /^Tsunami possible/)
})

test('two quakes in the same file stay two quakes', () => {
  assert.equal(joinBmkg([[quake('a', 1000), quake('b', 1030)], [quake('a', 1000), quake('b', 1030)]]).length, 2)
})
