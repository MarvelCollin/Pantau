const ZOOM = 7
const SIZE = 512
const MOST_TILES = 40
const RESTING_MS = 5000
const ASK_AGAIN_MS = 60_000

interface Tile {
  heights?: Int16Array
  usedAt: number
  askedAt: number
  loading: boolean
}

const tiles = new Map<string, Tile>()

async function load(template: string, x: number, y: number): Promise<Int16Array | undefined> {
  const answer = await fetch(template.replace('{z}', String(ZOOM)).replace('{x}', String(x)).replace('{y}', String(y)))
  if (!answer.ok) return
  const picture = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })
  if (!canvas) return
  canvas.drawImage(picture, 0, 0, SIZE, SIZE)
  picture.close()
  const { data } = canvas.getImageData(0, 0, SIZE, SIZE)
  return Int16Array.from({ length: SIZE * SIZE }, (_, i) => data[i * 4] * 256 + data[i * 4 + 1] - 32768)
}

function makeRoom(now: number): boolean {
  if (tiles.size < MOST_TILES) return true
  const [key, oldest] = [...tiles].reduce((a, b) => (b[1].usedAt < a[1].usedAt ? b : a))
  if (now - oldest.usedAt < RESTING_MS) return false
  return tiles.delete(key)
}

function tileAt(template: string, x: number, y: number): Int16Array | undefined {
  const key = `${x}/${y}`
  const now = performance.now()
  let tile = tiles.get(key)
  if (!tile) {
    if (!makeRoom(now)) return undefined
    tile = { usedAt: now, askedAt: -Infinity, loading: false }
    tiles.set(key, tile)
  }
  tile.usedAt = now
  if (!tile.heights && !tile.loading && now - tile.askedAt > ASK_AGAIN_MS) {
    const asked = tile
    asked.loading = true
    asked.askedAt = now
    load(template, x, y)
      .then((heights) => (asked.heights = heights))
      .catch(() => undefined)
      .finally(() => (asked.loading = false))
  }
  return tile.heights
}

function heightAt(template: string, column: number, row: number): number {
  const x = Math.floor(column / SIZE)
  const y = Math.floor(row / SIZE)
  const tile = tileAt(template, x, y)
  return tile ? Math.max(0, tile[(row - y * SIZE) * SIZE + column - x * SIZE]) : 0
}

export function lowGroundMetres(template: string, lon: number, lat: number): number {
  const world = SIZE * 2 ** ZOOM
  const column = (lon / 360 + 0.5) * world - 0.5
  const row = (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * world - 0.5
  const left = Math.floor(column)
  const top = Math.floor(row)
  const across = column - left
  const down = row - top
  const upper = heightAt(template, left, top) * (1 - across) + heightAt(template, left + 1, top) * across
  const lower = heightAt(template, left, top + 1) * (1 - across) + heightAt(template, left + 1, top + 1) * across
  return upper * (1 - down) + lower * down
}
