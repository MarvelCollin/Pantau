import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { test } from 'node:test'
import { UpstreamError } from '../lib/http.js'
import { aisFeed, applyMessage, collect, type AisMessage, type Ship } from './ships.js'

const now = Date.parse('2026-12-23T01:00:10Z')

function report(body: Record<string, unknown>, meta: Partial<AisMessage['MetaData']> = {}, type = 'PositionReport'): AisMessage {
  return {
    MessageType: type,
    MetaData: { MMSI: 525000001, ShipName: 'KM TEST  ', latitude: -6, longitude: 106.8, time_utc: '2026-12-23 01:00:00.123456789 +0000 UTC', ...meta },
    Message: { [type]: body },
  }
}

function single(msg: AisMessage): Ship | undefined {
  const fleet = new Map<number, Ship>()
  applyMessage(fleet, msg, now)
  return [...fleet.values()][0]
}

test('a normal report keeps old and new names and the ms of its time', () => {
  const ship = single(report({ Sog: 12.4, Cog: 88.1, TrueHeading: 90, NavigationalStatus: 0 }))
  assert.deepEqual(
    [ship?.name, ship?.speed, ship?.sog, ship?.course, ship?.cog, ship?.heading, ship?.status],
    ['KM TEST', 12.4, 12.4, 88.1, 88.1, 90, 0],
  )
  assert.equal(ship?.fixAt, Date.parse('2026-12-23T01:00:00.123Z'))
  assert.equal(ship?.time, ship?.fixAt)
})

test('the AIS "not available" values become null and zero stays zero', () => {
  const unknown = single(report({ Sog: 102.3, Cog: 360, TrueHeading: 511, NavigationalStatus: 15 }))
  assert.deepEqual([unknown?.speed, unknown?.course, unknown?.heading, unknown?.sog, unknown?.cog, unknown?.status], [null, null, null, undefined, undefined, undefined])
  const still = single(report({ Sog: 0, Cog: 0, TrueHeading: 0 }))
  assert.deepEqual([still?.speed, still?.course, still?.heading], [0, 0, 0])
})

test('impossible positions are rejected', () => {
  for (const meta of [{ latitude: 91 }, { longitude: 181 }, { latitude: 0, longitude: 0 }, { latitude: NaN }, { MMSI: 0 }]) assert.equal(single(report({ Sog: 1 }, meta)), undefined)
})

test('static data adds the name without moving a known ship, and an older report never wins', () => {
  const fleet = new Map<number, Ship>()
  applyMessage(fleet, report({ Sog: 5, Cog: 10 }), now)
  applyMessage(fleet, report({ Type: 70, Destination: 'JAKARTA ' }, { latitude: 1, time_utc: '2026-12-23 01:00:05 +0000 UTC' }, 'ShipStaticData'), now)
  applyMessage(fleet, report({ Sog: 9 }, { latitude: 2, time_utc: '2026-12-23 00:59:00 +0000 UTC' }), now)
  const ship = fleet.get(525000001)
  assert.deepEqual([ship?.lat, ship?.speed, ship?.shipType, ship?.destination], [-6, 5, 70, 'JAKARTA'])
})

test('feed address and key come from the environment and the old key name still works', () => {
  assert.equal(aisFeed({}), null)
  assert.deepEqual(aisFeed({ AISSTREAM_KEY: 'k' }), { url: 'wss://stream.aisstream.io/v0/stream', key: 'k', source: 'aisstream.io' })
  assert.deepEqual(aisFeed({ AIS_STREAM_URL: 'wss://ais.example.org/v0', AIS_STREAM_KEY: 'n', AISSTREAM_KEY: 'k' }), {
    url: 'wss://ais.example.org/v0',
    key: 'n',
    source: 'ais.example.org',
  })
})

function frame(text: string): Buffer {
  const body = Buffer.from(text)
  const head = body.length < 126 ? Buffer.from([0x82, body.length]) : Buffer.from([0x82, 126, body.length >> 8, body.length & 255])
  return Buffer.concat([head, body])
}

async function withFeed(messages: string[], run: (url: string) => Promise<void>) {
  const server = http.createServer()
  const sockets: Duplex[] = []
  server.on('upgrade', (req, socket) => {
    sockets.push(socket)
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    socket.once('data', () => messages.forEach((m) => socket.write(frame(m))))
    socket.on('error', () => undefined)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await run(`ws://127.0.0.1:${(server.address() as AddressInfo).port}`)
  } finally {
    for (const socket of sockets) socket.destroy()
    server.close()
  }
}

test('a listen with ships resolves, an empty or refused one rejects', async () => {
  await withFeed([JSON.stringify(report({ Sog: 3 }))], async (url) => {
    const fleet = new Map<number, Ship>()
    await collect({ url, key: 'k', source: 'test' }, fleet, 300)
    assert.equal(fleet.size, 1)
  })
  await withFeed([], async (url) => {
    await assert.rejects(collect({ url, key: 'k', source: 'test' }, new Map(), 150), (e) => e instanceof UpstreamError && e.status === 504)
  })
  await withFeed([JSON.stringify({ error: 'Api Key Is Not Valid' })], async (url) => {
    await assert.rejects(collect({ url, key: 'k', source: 'test' }, new Map(), 1000), (e) => e instanceof UpstreamError && e.status === 401)
  })
})
