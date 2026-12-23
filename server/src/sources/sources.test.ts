import { mergeGroups } from './satellites.js'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { volcanoSnapshot } from '../snapshots/volcanoes.js'
import { ispuOf, readingTimes } from './air.js'
import { loadFireCrews } from './fireCrews.js'
import { parseFires } from './fires.js'
import { parseMagmaMarkers, parseMagmaSession } from './magma.js'
import { englishPlace, fromBmkg, mergeQuakes, type Quake } from './quakes.js'
import { areVolcanoesValid, toVolcanoes, type Volcano } from './volcanoes.js'

const HEADER = 'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight'
const now = Date.parse('2026-12-22T19:00:00Z')

test('fires are kept for 24 hours counted from now', () => {
  const csv = [
    HEADER,
    '-4.0381,104.33353,333.3,0.4,0.37,2026-12-22,0644,N20,nominal,2.0NRT,292.43,4.3,D',
    '-4.1,104.4,333.3,0.4,0.37,2026-12-21,1859,N20,high,2.0NRT,292.43,4.3,N',
    '15.1,104.4,333.3,0.4,0.37,2026-12-22,1800,N20,high,2.0NRT,292.43,4.3,N',
    '',
  ].join('\n')
  assert.deepEqual(parseFires(csv, 'n', now), [[-4.038, 104.334, 4.3, 'n', Date.parse('2026-12-22T06:44:00Z') / 1000, 0, 'n']])
})

test('heat at a smelter names the plant', () => {
  const csv = `${HEADER}\n-2.83,122.17,333.3,0.4,0.37,2026-12-22,0644,N20,nominal,2.0NRT,292.43,4.3,D\n`
  assert.equal(parseFires(csv, 'n', now)[0][7], 'Morowali industrial park')
})

test('a file with only a header, or only old rows, is an error', () => {
  assert.throws(() => parseFires(`${HEADER}\n`, 'n', now))
  assert.throws(() => parseFires(`${HEADER}\n-4,104,333,0.4,0.37,2026-11-12,0644,N,nominal,2.0NRT,292,4.3,D\n`, 'n', now))
  assert.throws(() => parseFires('<html></html>', 'n', now))
})

test('the bundled volcano snapshot is valid and has its real time', () => {
  assert.ok(areVolcanoesValid(volcanoSnapshot.items))
  assert.equal(volcanoSnapshot.items.length, 69)
  assert.ok(volcanoSnapshot.fetchedAt > Date.parse('2026-12-01'))
})

test('too few volcanoes, a wrong level or a place outside Indonesia is invalid', () => {
  const items = volcanoSnapshot.items
  const change = (patch: object) => [{ ...items[0], ...patch } as Volcano, ...items.slice(1)]
  assert.equal(areVolcanoesValid(items.slice(0, 59)), false)
  assert.equal(areVolcanoesValid(Array.from({ length: 70 }, () => items[0])), false)
  for (const patch of [{ level: 0 }, { level: 5 }, { level: null }, { lat: 60 }, { lon: undefined }]) assert.equal(areVolcanoesValid(change(patch)), false)
})

test('markers and session are read from the MAGMA page, and a page without them gives nothing', () => {
  const marker = { ga_code: 'AWU', ga_nama_gapi: 'Awu', ga_kab_gapi: 'a', ga_prov_gapi: 'b dan c', ga_elev_gapi: 1, ga_lon_gapi: 125, ga_lat_gapi: 3, ga_status: 3, has_vona: false, erupt_icon: false }
  const html = `<meta name="csrf-token" content="tok"><script>var markersGunungApi = ${JSON.stringify([marker])}; url: 'https://magma.esdm.go.id/v1/json/var?signature=ab12'</script>`
  assert.equal(toVolcanoes(parseMagmaMarkers(html) ?? [])[0].level, 3)
  assert.equal(toVolcanoes(parseMagmaMarkers(html) ?? [])[0].province, 'b and c')
  assert.deepEqual(parseMagmaSession(html, 'c=1'), { cookie: 'c=1', token: 'tok', url: 'https://magma.esdm.go.id/v1/json/var?signature=ab12' })
  assert.equal(parseMagmaMarkers('<html></html>'), undefined)
  assert.equal(parseMagmaSession('<html></html>', 'c=1'), undefined)
})

test('BMKG places are written in English, with and without "arah"', () => {
  assert.equal(englishPlace('Pusat gempa berada di laut 75 km arah Barat Daya Kab. Pangandaran'), 'At sea, 75 km south-west of Kab. Pangandaran')
  assert.equal(englishPlace('Pusat gempa berada di laut 87 km Barat Daya Tanggamus'), 'At sea, 87 km south-west of Tanggamus')
  assert.equal(englishPlace('Pusat gempa berada di darat 7 km timur Padang Panjang'), 'On land, 7 km east of Padang Panjang')
  assert.equal(englishPlace('102 km BaratLaut SABURAIJUA-NTT'), '102 km north-west of Saburaijua, NTT')
})

const wib = (value: string) => Date.parse(`${value.replace(' ', 'T')}+07:00`)

test('a station ahead of every western station is read in its own zone even when the feed lags', () => {
  const readings = [
    { id: 'jakarta', raw: '2026-12-23 01:00:00', province: 'DKI Jakarta' },
    { id: 'samarinda', raw: '2026-12-23 02:00:00', province: 'Kalimantan Timur' },
    { id: 'balikpapan', raw: '2026-12-23 01:00:00', province: 'Kalimantan Timur' },
    { id: 'jayapura', raw: '2026-12-23 03:00:00', province: 'Papua' },
  ]
  for (const at of ['2026-12-23 01:30:00', '2026-12-23 04:30:00']) {
    const times = readingTimes(readings, wib(at), new Set())
    for (const { id } of readings) assert.equal(times.get(id), wib('2026-12-23 01:00:00'), `${id} at ${at}`)
  }
})

test('a station once proven to use local time stays so when it lags itself', () => {
  const clocks = new Set<string>()
  const read = (raw: string, at: string) =>
    readingTimes(
      [
        { id: 'jakarta', raw: at, province: 'DKI Jakarta' },
        { id: 'manado', raw, province: 'Sulawesi Utara' },
      ],
      wib(at),
      clocks,
    ).get('manado')
  assert.equal(read('2026-12-23 02:00:00', '2026-12-23 01:00:00'), wib('2026-12-23 01:00:00'))
  assert.equal(read('2026-12-23 02:00:00', '2026-12-23 02:00:00'), wib('2026-12-23 01:00:00'))
})

test('satellite groups merge without repeats or objects that have no valid time', () => {
  const item = (id: number, name: string, epoch = '2026-12-22T10:00:00.000000') => ({ NORAD_CAT_ID: id, OBJECT_NAME: name, EPOCH: epoch })
  const merged = mergeGroups([[item(25544, 'ISS (ZARYA)'), item(1, 'BROKEN', '')], [item(25544, 'ISS (ZARYA)'), item(20580, 'HST')]])
  assert.deepEqual(merged.map((o) => o.OBJECT_NAME), ['ISS (ZARYA)', 'HST'])
})

test('a station without a reading is not shown as clean air', () => {
  for (const empty of [{}, { nilai: null, val: null }, { nilai: '', val: ' ' }, { nilai: '-' }, { nilai: '-1' }]) assert.equal(ispuOf(empty), undefined)
  assert.equal(ispuOf({ nilai: '0' }), 0)
  assert.equal(ispuOf({ nilai: '', val: '87' }), 87)
  assert.equal(ispuOf({ nilai: 1169 }), 1169)
})

test('one BMKG quake replaces one USGS quake, an aftershock a minute later stays', () => {
  const quake = (id: string, source: Quake['source'], sec: number, lat = -8): Quake => ({ id, source, time: sec * 1000, lat, lon: 115, mag: 6, depthKm: 10, place: '' })
  const main = quake('bmkg', 'BMKG', 1000)
  const merged = mergeQuakes([main], [quake('aftershock', 'USGS', 1070, -8.2), quake('same', 'USGS', 997, -8.1), quake('far', 'USGS', 1001, -3)])
  assert.deepEqual(merged.map((q) => q.id), ['aftershock', 'far', 'bmkg'])
})

test('the shake map points at the host that serves the picture', () => {
  const quake = fromBmkg({
    DateTime: '2026-12-22T22:52:10+00:00',
    Coordinates: '-6.83,107.09',
    Magnitude: '3.0',
    Kedalaman: '9 km',
    Wilayah: 'Pusat gempa berada di darat 5 km Barat Daya Kab. Cianjur',
    Shakemap: '20261223055210.mmi.jpg',
  })
  assert.equal(quake?.shakemap, 'https://cdn.bmkg.go.id/20261223055210.mmi.jpg')
})

test('crew reports do not wait for every batch when the height service is down', async () => {
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
  const reports = Array.from({ length: 450 }, (_, i) => ({
    geometry: { coordinates: [110 + i / 1000, -2] },
    properties: { nama_daops: 'DAOPS TANPA POS', tanggal: today, tanggal_lpr: today, lokasi: 'x' },
  }))
  let heightCalls = 0
  const fetchMock = mock.method(globalThis, 'fetch', async (input: string) => {
    if (input.includes('/elevation')) {
      heightCalls++
      return new Response('', { status: 429 })
    }
    return Response.json({ data: { features: input.includes('/groundcheck') ? reports : [] } })
  })
  try {
    const loaded = await loadFireCrews()
    assert.equal(loaded.value.reports.length, 450)
    assert.equal(heightCalls, 1)
  } finally {
    fetchMock.mock.restore()
  }
})
