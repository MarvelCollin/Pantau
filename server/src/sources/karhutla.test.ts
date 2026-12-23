import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { cached } from '../lib/cache.js'
import { industryAt } from './industry.js'
import { KARHUTLA_POLICY, loadKarhutla, type Karhutla } from './karhutla.js'
import { clusters, loadSmoke } from './smoke.js'
import { VOLCANO_POLICY, type Volcano } from './volcanoes.js'

const spot = (lat: number, lon: number) => ({
  geometry: { coordinates: [lon, lat] },
  properties: { date_hotspot_ori: '2026-12-22T05:29:00.000000Z', sumber: 'NASA-NOAA21', confidence_level: 'high', counter: 1, desa: 'A', kecamatan: 'B', kabkota: 'C', nama_provinsi: 'D' },
})

const awu = { code: 'AWU', name: 'Awu', level: 3, lat: 3.68, lon: 125.45 } as Volcano

async function answer(body: object, work: () => Promise<void>) {
  await cached('volcanoes', VOLCANO_POLICY, async () => [awu])
  const fetchMock = mock.method(globalThis, 'fetch', async () => Response.json(body))
  try {
    await work()
  } finally {
    fetchMock.mock.restore()
  }
}

test('smelter heat gets the name of its site and is no smoke source, a forest fire is', async () => {
  const smelter = Array.from({ length: 6 }, (_, i) => spot(0.4845 + i / 1000, 127.99))
  const forest = Array.from({ length: 5 }, (_, i) => spot(1.076 + i / 1000, 117.15))
  await answer({ features: [...smelter, ...forest, spot(3.68, 125.45)] }, async () => {
    const { value } = await loadKarhutla()
    const at = (lat: number) => value.hotspots.find((h) => h[0] === lat)
    assert.equal(at(0.485)?.[8], 'Weda Bay industrial park')
    assert.equal(at(0.485)?.[7], null)
    assert.equal(at(1.076)?.length, 7)
    assert.deepEqual(at(3.68)?.slice(7), ['AWU'])
    assert.deepEqual(clusters(value).map((c) => c.count), [5])
  })
})

test('known sites match the hotspots measured over them on 22 December 2026', () => {
  for (const [lat, lon, name] of [
    [-2.575, 121.3819, 'Sorowako nickel smelter'],
    [-2.8297, 122.1717, 'Morowali industrial park'],
    [-1.564, 127.4277, 'Obi nickel smelters'],
    [-2.0092, 121.4279, 'North Morowali nickel smelters'],
  ] as const)
    assert.equal(industryAt(lat, lon), name)
  assert.equal(industryAt(-8.32, 140.86), undefined)
})

test('a day without hotspots is an answer, unreadable hotspots are an error', async () => {
  await answer({ features: [] }, async () => assert.deepEqual((await loadKarhutla()).value.hotspots, []))
  await answer({ features: [{ geometry: null }] }, async () => {
    await assert.rejects(loadKarhutla())
  })
})

test('smoke names the air source as missing when it sends no values', async () => {
  const data: Karhutla = { places: [['A', 'B', 'C', 'D']], volcanoes: {}, hotspots: Array.from({ length: 5 }, () => [-2, 113, 'h', 'n', 1, 0, 1]) }
  await cached('karhutla', KARHUTLA_POLICY, async () => data)
  const time = Array.from({ length: 25 }, (_, i) => 1_797_984_000 + i * 3600)
  const smokeWith = async (pm: number | null) => {
    const fetchMock = mock.method(globalThis, 'fetch', async (input: string) => {
      const count = new URL(input).searchParams.get('latitude')?.split(',').length ?? 0
      const fill = (value: number | null) => time.map(() => value)
      const hourly = { time, pm2_5: fill(pm), wind_speed_10m: fill(2), wind_direction_10m: fill(90), wind_speed_925hPa: fill(3), wind_direction_925hPa: fill(90) }
      return Response.json(Array.from({ length: count }, () => ({ latitude: 0, longitude: 0, hourly })))
    })
    try {
      return (await loadSmoke()).meta
    } finally {
      fetchMock.mock.restore()
    }
  }
  assert.deepEqual((await smokeWith(12)).missing, [])
  const silent = await smokeWith(null)
  assert.deepEqual([silent.missing, silent.retryInSec], [['Open-Meteo Air Quality'], 600])
})
