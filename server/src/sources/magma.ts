import { cached } from '../lib/cache.js'
import { UpstreamError, withRetry } from '../lib/http.js'
import { patientRequest, type PatientOptions, type PatientResponse } from '../lib/patientHttp.js'

export interface MagmaMarker {
  ga_code: string
  ga_nama_gapi: string
  ga_kab_gapi: string
  ga_prov_gapi: string
  ga_elev_gapi: number
  ga_lon_gapi: number
  ga_lat_gapi: number
  ga_status: number
  has_vona: boolean
  erupt_icon: boolean
  noticenumber?: string
}

export interface MagmaSession {
  cookie: string
  token: string
  url: string
}

export interface MagmaPage {
  markers?: MagmaMarker[]
  session?: MagmaSession
}

export const MAGMA_PAGE = 'https://magma.esdm.go.id/v1'
const UA = 'pantau/1.0 (+https://marvelcollin.com/pantau/)'
const CONNECT_MS = 25_000
const TOTAL_MS = 28_000

export function parseMagmaMarkers(html: string): MagmaMarker[] | undefined {
  const match = /markersGunungApi\s*=\s*(\[\{[\s\S]*?\}\])/.exec(html)
  if (!match) return undefined
  try {
    return JSON.parse(match[1]) as MagmaMarker[]
  } catch {
    return undefined
  }
}

export function parseMagmaSession(html: string, cookie: string): MagmaSession | undefined {
  const token = /name="csrf-token" content="([^"]+)"/.exec(html)?.[1]
  const url = /https:\/\/magma\.esdm\.go\.id\/v1\/json\/var\?signature=[a-f0-9]+/.exec(html)?.[0]
  return token && url && cookie ? { cookie, token, url } : undefined
}

export function magmaRequest(url: string, options: Pick<PatientOptions, 'method' | 'headers' | 'body'> = {}): Promise<PatientResponse> {
  return withRetry(
    async (leftMs) => {
      const res = await patientRequest('MAGMA', url, {
        ...options,
        headers: { 'user-agent': UA, ...options.headers },
        connectMs: Math.min(CONNECT_MS, leftMs),
        totalMs: Math.ceil(leftMs),
      })
      if (res.status !== 200) throw new UpstreamError('MAGMA', res.status)
      return res
    },
    { budgetMs: TOTAL_MS },
  )
}

export async function magmaPage(): Promise<{ page: MagmaPage; fetchedAt: number }> {
  const { entry } = await cached('magma:page', { ttl: 600, swr: 0, sie: 0 }, async () => {
    const res = await magmaRequest(MAGMA_PAGE)
    const page: MagmaPage = { markers: parseMagmaMarkers(res.text), session: parseMagmaSession(res.text, res.cookie) }
    if (!page.markers && !page.session) throw new UpstreamError('MAGMA', 502)
    return page
  })
  return { page: entry.value, fetchedAt: entry.fetchedAt }
}
