import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({
  resolve: (specifier, context, next) => next(/^\.{1,2}\/.*\/[^./]+$|^\.\/[^./]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
})

interface Page {
  state: unknown
  url: URL
}

let opened = 0

async function open(address = '?layers=flights,quakes,volcanoes', state: unknown = null) {
  const pages: Page[] = [{ state, url: new URL(`https://pantau.test/pantau/${address}`) }]
  let at = 0
  const window = new EventTarget()
  const history = {
    get state() {
      return pages[at].state
    },
    replaceState: (next: unknown, _: string, url?: string) => {
      pages[at] = { state: structuredClone(next), url: url ? new URL(url, pages[at].url) : pages[at].url }
    },
    pushState: (next: unknown, _: string, url: string) => {
      pages.splice(at + 1, pages.length, { state: structuredClone(next), url: new URL(url, pages[at].url) })
      at++
    },
    go: (by: number) =>
      setTimeout(() => {
        at += by
        window.dispatchEvent(new Event('popstate'))
      }),
    back: () => history.go(-1),
  }
  const query = { matches: false, addEventListener: () => undefined }
  Object.assign(globalThis, { window, history, matchMedia: () => query, document: { documentElement: { dataset: {} } } })
  Object.defineProperty(globalThis, 'location', { configurable: true, get: () => pages[at].url })
  const { useStore }: typeof import('./store.ts') = await import(`./store.ts?${++opened}`)
  const wait = () => new Promise((resolve) => setTimeout(resolve, 5))
  return {
    state: useStore.getState,
    wait,
    depth: () => at,
    layers: () => pages[at].url.searchParams.get('layers'),
    saved: () => pages[at],
    go: (by: number) => {
      history.go(by)
      return wait()
    },
  }
}

const plane = { kind: 'item', layer: 'flights', id: 'abc' } as const
const semeru = { kind: 'item', layer: 'volcanoes', id: 'SMR' } as const
const picks = [{ ...plane, title: 'GA 1' }, { ...semeru, title: 'Semeru' }]
const jakarta = { code: 'WIII', label: 'Jakarta (CGK)' }

test('Back from an airport found over another page shows that page, not an empty one', async () => {
  const app = await open()
  app.state().open('layers')
  app.state().setSearching(true, true)
  app.state().openAirport(jakarta)
  assert.equal(app.state().route, 'airport')
  await app.go(-1)
  assert.equal(app.state().route, 'layers')
})

test('Forward returns to the page that was open', async () => {
  const app = await open()
  app.state().open('about')
  await app.go(-1)
  assert.equal(app.state().route, 'home')
  await app.go(1)
  assert.equal(app.state().route, 'about')
})

test('Forward after closing a card does not move the map to a card that is gone', async () => {
  const app = await open()
  app.state().select(semeru)
  app.state().select(plane)
  await app.go(-1)
  assert.equal(app.state().selection?.kind, 'item')
  app.state().select(null)
  await app.wait()
  await app.go(1)
  assert.equal(app.state().selection, null)
  assert.equal((app.saved().state as { view?: unknown }).view, undefined)
})

test('Forward after closing a flight of an airport shows the airport list again', async () => {
  const app = await open()
  app.state().openAirport(jakarta)
  app.state().select(plane)
  app.state().select(null)
  await app.wait()
  assert.equal(app.state().route, 'airport')
  await app.go(1)
  assert.equal(app.state().selection, null)
  assert.equal(app.state().route, 'airport')
  assert.equal(app.state().airportFilter?.code, 'WIII')
})

test('searching for the card that is open adds no step', async () => {
  const app = await open()
  app.state().select(semeru)
  const depth = app.depth()
  app.state().setSearching(true, true)
  app.state().select(semeru)
  await app.wait()
  assert.equal(app.depth(), depth)
  assert.deepEqual(app.state().selection, semeru)
  assert.equal(app.state().searching, false)
  assert.equal((app.saved().state as { view?: unknown }).view, undefined)
})

test('searching for the airport whose list is open adds no step', async () => {
  const app = await open()
  app.state().openAirport(jakarta)
  const depth = app.depth()
  app.state().setSearching(true, true)
  app.state().openAirport(jakarta)
  await app.wait()
  assert.equal(app.depth(), depth)
  assert.equal(app.state().route, 'airport')
  assert.equal(app.state().searching, false)
  await app.go(-1)
  assert.equal(app.state().route, 'home')
})

test('searching for the airport of the open flight goes back to its list', async () => {
  const app = await open()
  app.state().openAirport(jakarta)
  const depth = app.depth()
  app.state().select(plane)
  app.state().setSearching(true, true)
  app.state().openAirport(jakarta)
  await app.wait()
  assert.equal(app.depth(), depth)
  assert.equal(app.state().selection, null)
  assert.equal(app.state().route, 'airport')
  assert.equal(app.state().airportFilter?.code, 'WIII')
})

test('closing the search page over a list of picks keeps the list', async () => {
  const app = await open()
  app.state().offer(picks, [110, -7])
  app.state().setSearching(true, true)
  app.state().setSearching(false, true)
  await app.wait()
  assert.deepEqual(app.state().picks, picks)
  assert.equal(app.state().detent, 'half')
})

test('Back from a list of picks gives the sheet its old height', async () => {
  const app = await open()
  assert.equal(app.state().detent, 'peek')
  app.state().offer(picks, [110, -7])
  await app.go(-1)
  assert.deepEqual([app.state().picks.length, app.state().detent, app.depth()], [0, 'peek', 0])
})

test('an item picked or searched from an airport list is one Back away from it', async () => {
  for (const between of ['picks', 'search']) {
    const app = await open()
    app.state().openAirport(jakarta)
    if (between === 'picks') app.state().offer(picks, [110, -7])
    else app.state().setSearching(true, true)
    app.state().select(plane)
    assert.equal(app.depth(), 2, between)
    await app.go(-1)
    assert.deepEqual([app.state().route, app.state().airportFilter, app.state().selection], ['airport', jakarta, null])
    await app.go(-1)
    assert.deepEqual([app.state().route, app.state().airportFilter], ['home', null])
  }
})

test('closing an item from an airport list returns to the list', async () => {
  const app = await open()
  app.state().openAirport(jakarta)
  app.state().select(plane)
  app.state().select(semeru)
  app.state().select(null)
  assert.equal(app.state().route, 'airport')
  await app.wait()
  assert.deepEqual([app.state().route, app.depth()], ['airport', 1])
})

test('closing an item opened over a page never shows that page in between', async () => {
  const app = await open()
  app.state().open('about')
  app.state().select(plane)
  app.state().select(null)
  assert.equal(app.state().route, 'home')
  await app.wait()
  assert.deepEqual([app.state().route, app.depth()], ['home', 0])
})

test('choosing the shared item again adds no second Back step', async () => {
  const app = await open('?layers=flights&focus=flights:abc')
  app.state().select(plane)
  assert.equal(app.depth(), 0)
})

test('a layer switched on for one item goes off again when it closes', async () => {
  const fire = 'karhutla,smoke,firecrews,air'
  const app = await open(`?layers=${fire}`)
  app.state().select(semeru)
  assert.ok(app.state().enabled.includes('volcanoes'))
  assert.equal(app.layers(), fire)
  app.state().select(plane)
  assert.ok(app.state().enabled.includes('flights') && !app.state().enabled.includes('volcanoes'))
  await app.go(-1)
  assert.ok(app.state().enabled.includes('volcanoes') && !app.state().enabled.includes('flights'))
  app.state().select(null)
  assert.equal(app.state().enabled.join(), fire)
  await app.wait()
  assert.equal(app.state().enabled.join(), fire)
})

test('a shared link to an item outside its view gives the view back too', async () => {
  const app = await open('?layers=ships&focus=volcanoes:SMR')
  assert.deepEqual(app.state().enabled, ['ships', 'volcanoes'])
  app.state().select(null)
  assert.deepEqual(app.state().enabled, ['ships'])
})

test('a layer that was on stays on, and a switch the user turns is kept', async () => {
  const app = await open()
  app.state().select(semeru)
  app.state().select(null)
  await app.wait()
  assert.equal(app.layers(), 'flights,quakes,volcanoes')
  app.state().toggleLayer('ships')
  assert.equal(app.layers(), 'flights,quakes,volcanoes,ships')
})

test('a reload keeps the page or list that was open', async () => {
  const before = await open()
  before.state().open('layers')
  const page = await open('?layers=flights', before.saved().state)
  assert.deepEqual([page.state().route, page.state().detent], ['layers', 'half'])
  page.state().offer(picks, [110, -7])
  const list = await open('?layers=flights', page.saved().state)
  assert.deepEqual([list.state().picks, list.state().spot], [picks, [110, -7]])
})
