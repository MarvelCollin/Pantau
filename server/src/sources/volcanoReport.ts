import { UpstreamError } from '../lib/http.js'
import { MAGMA_PAGE, magmaPage, magmaRequest } from './magma.js'

export interface VolcanoReport {
  period: string
  author?: string
  visual?: string
  photo?: string
  weather?: string
  seismic: string[]
  seismicChart?: string
  advice?: string
}

function clean(value?: string): string | undefined {
  if (!value) return undefined
  const text = value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&deg;/g, '°')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
  return text || undefined
}

interface MagmaVar {
  data?: {
    laporan?: { tanggal?: string; pembuat?: string }
    visual?: { deskripsi?: string; foto?: string }
    klimatologi?: { deskripsi?: string }
    gempa?: { deskripsi?: string[]; grafik?: string }
    rekomendasi?: string
  }
}

function parseReport(text: string): MagmaVar {
  try {
    return JSON.parse(text) as MagmaVar
  } catch {
    throw new UpstreamError('MAGMA', 502)
  }
}

export async function loadVolcanoReport(code: string): Promise<VolcanoReport> {
  const { page } = await magmaPage()
  if (!page.session) throw new UpstreamError('MAGMA', 502)
  const res = await magmaRequest(page.session.url, {
    method: 'POST',
    headers: {
      cookie: page.session.cookie,
      'x-csrf-token': page.session.token,
      'x-requested-with': 'XMLHttpRequest',
      referer: MAGMA_PAGE,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: `ga_code=${encodeURIComponent(code)}`,
  })
  const json = parseReport(res.text)
  const d = json.data
  if (!d) throw new UpstreamError('MAGMA', 404)
  return {
    period: clean(d.laporan?.tanggal) ?? 'Latest report',
    author: clean(d.laporan?.pembuat),
    visual: clean(d.visual?.deskripsi),
    photo: d.visual?.foto,
    weather: clean(d.klimatologi?.deskripsi),
    seismic: (d.gempa?.deskripsi ?? []).map((x) => clean(x)).filter((x): x is string => !!x),
    seismicChart: d.gempa?.grafik,
    advice: clean(d.rekomendasi),
  }
}
