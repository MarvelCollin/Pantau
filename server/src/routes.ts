import type { Hono } from 'hono'
import { z } from 'zod'
import { serve } from './lib/respond.js'
import { loadQuakes } from './sources/quakes.js'
import { flightCache, loadFlights, loadOverview, loadPhoto, photoCache, snapCell } from './sources/flights.js'
import { loadVolcanoes, VOLCANO_POLICY } from './sources/volcanoes.js'
import { loadVolcanoReport } from './sources/volcanoReport.js'
import { loadFires } from './sources/fires.js'
import { loadReports } from './sources/reports.js'
import { KARHUTLA_POLICY, loadKarhutla } from './sources/karhutla.js'
import { loadSmoke } from './sources/smoke.js'
import { loadFireCrews } from './sources/fireCrews.js'
import { loadAir } from './sources/air.js'
import { loadCameras, resolveStream } from './sources/cameras.js'
import { loadSatellites, SATELLITE_POLICY } from './sources/satellites.js'
import { aisFeed, loadShips, SHIP_POLICY } from './sources/ships.js'

const cellQuery = z.object({
  lat: z.string().trim().min(1).pipe(z.coerce.number<string>().min(-85).max(85)),
  lon: z.string().trim().min(1).pipe(z.coerce.number<string>().min(-180).max(180)),
})

export function registerRoutes(app: Hono) {
  app.get('/quakes', (c) => serve(c, 'quakes', { ttl: 120, swr: 240, sie: 3600 }, loadQuakes))

  app.get('/flights/photo', (c) => {
    const hex = (c.req.query('hex') ?? '').toLowerCase()
    if (!/^[0-9a-f]{6}$/.test(hex)) return c.json({ error: 'invalid_query' }, 400)
    return serve(c, `photo:${hex}`, { ttl: 86400, swr: 86400, sie: 7 * 86400 }, () => loadPhoto(hex), photoCache)
  })

  app.get('/flights/overview', (c) => serve(c, 'flights:overview', { ttl: 30, swr: 5, sie: 600 }, loadOverview))

  app.get('/volcanoes', (c) => serve(c, 'volcanoes', VOLCANO_POLICY, loadVolcanoes))

  app.get('/volcanoes/report', (c) => {
    const code = (c.req.query('code') ?? '').toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) return c.json({ error: 'invalid_query' }, 400)
    return serve(c, `volcano:${code}`, { ttl: 1800, swr: 3600, sie: 86400 }, () => loadVolcanoReport(code))
  })

  app.get('/fires', (c) => serve(c, 'fires', { ttl: 1800, swr: 3600, sie: 86400 }, loadFires))

  app.get('/karhutla', (c) => serve(c, 'karhutla', KARHUTLA_POLICY, loadKarhutla))

  app.get('/karhutla/smoke', (c) => serve(c, 'karhutla:smoke', { ttl: 5400, swr: 3600, sie: 21600 }, loadSmoke))

  app.get('/karhutla/crews', (c) => serve(c, 'karhutla:crews', { ttl: 1800, swr: 3600, sie: 86400 }, loadFireCrews))

  app.get('/air', (c) => serve(c, 'air', { ttl: 900, swr: 1800, sie: 21600 }, loadAir))

  app.get('/reports', (c) => serve(c, 'reports', { ttl: 300, swr: 600, sie: 3600 }, loadReports))

  app.get('/satellites', (c) => serve(c, 'satellites', SATELLITE_POLICY, loadSatellites))

  app.get('/ships', (c) => {
    const feed = aisFeed()
    if (!feed) {
      c.header('Cache-Control', 'public, max-age=300, s-maxage=300')
      return c.json({ error: 'needs_key' }, 503)
    }
    return serve(c, 'ships', SHIP_POLICY, () => loadShips(feed))
  })

  app.get('/cameras', (c) => serve(c, 'cameras', { ttl: 240, swr: 600, sie: 86400 }, loadCameras))

  app.get('/cameras/stream', (c) => {
    const id = c.req.query('id') ?? ''
    if (!/^bm-[A-Za-z0-9_-]{2,24}$/.test(id)) return c.json({ error: 'invalid_query' }, 400)
    return serve(c, `stream:${id}`, { ttl: 6 * 3600, swr: 6 * 3600, sie: 86400 }, () => resolveStream(id))
  })

  app.get('/flights', (c) => {
    const parsed = cellQuery.safeParse(c.req.query())
    if (!parsed.success) return c.json({ error: 'invalid_query' }, 400)
    const { lat, lon } = parsed.data
    if (snapCell(lat) !== lat || snapCell(lon) !== lon) return c.json({ error: 'cell_not_snapped' }, 400)
    return serve(c, `flights:${lat}:${lon}`, { ttl: 12, swr: 6, sie: 120 }, () => loadFlights(lat, lon), flightCache)
  })
}
