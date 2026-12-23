const ZOOM = 7
const SIZE = 512
const MOST_TILES = 12

const tiles = new Map<string, Int16Array | null>()

async function load(template: string, key: string, x: number, y: number) {
  const answer = await fetch(template.replace('{z}', String(ZOOM)).replace('{x}', String(x)).replace('{y}', String(y)))
  if (!answer.ok) return
  const picture = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })
  if (!canvas) return
  canvas.drawImage(picture, 0, 0, SIZE, SIZE)
  picture.close()
  const { data } = canvas.getImageData(0, 0, SIZE, SIZE)
  tiles.set(key, Int16Array.from({ length: SIZE * SIZE }, (_, i) => data[i * 4] * 256 + data[i * 4 + 1] - 32768))
}

function heightAt(template: string, column: number, row: number): number {
  const x = Math.floor(column / SIZE)
  const y = Math.floor(row / SIZE)
  const key = `${x}/${y}`
  const tile = tiles.get(key)
  if (tile === undefined) {
    if (tiles.size >= MOST_TILES) tiles.clear()
    tiles.set(key, null)
    load(template, key, x, y).catch(() => undefined)
  }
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
