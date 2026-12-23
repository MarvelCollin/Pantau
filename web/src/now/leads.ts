import { isLate } from '../layers/late.ts'
import { missingText } from '../layers/missing.ts'
import type { LayerId } from '../layers/registry'
import type { ViewId } from '../layers/views'
import { formatAgo, formatNumber, plural } from '../lib/format.ts'
import type { LayerStatus } from '../state/store'

export interface Lead {
  layer: LayerId
  title: string
  sub: string
  lists?: boolean
}

type Statuses = Partial<Record<LayerId, LayerStatus>>

export const viewTitles: Record<ViewId, string> = {
  overview: 'In Indonesia now',
  sky: 'In the sky now',
  sea: 'At sea now',
  earth: 'Quakes and volcanoes now',
  fire: 'Fires and air now',
  rain: 'Rain and floods now',
  cameras: 'On the roads now',
}

function dead(status: LayerStatus | undefined): boolean {
  return status?.state === 'needs_key' || (status?.state === 'error' && !status.fetchedAt)
}

export const mainLayer: Partial<Record<ViewId, LayerId>> = { sky: 'flights', sea: 'ships', cameras: 'cameras', fire: 'karhutla', rain: 'reports' }

const lateTitles: Partial<Record<LayerId, string>> = { flights: 'Plane data is late', ships: 'Ship data is late', cameras: 'Camera data is late', karhutla: 'Fire data is late', reports: 'Flood reports are late' }

export function leadFor(view: ViewId, status: Statuses, online = true, now = Date.now()): Lead | undefined {
  const main = mainLayer[view]
  const late = !!main && (status[main]?.count === 0 || main === 'reports') && isLate(main, status[main], now)
  if (main && !online && (late || status[main]?.count === undefined)) return { layer: main, title: 'You are offline', sub: 'This loads by itself when you are back' }
  if (late) return { layer: main, title: lateTitles[main]!, sub: `The last answer is from ${formatAgo(status[main]!.fetchedAt!, now)}, new data loads by itself` }
  const count = (id: LayerId) => status[id]?.count
  const { flights, ships, cameras, karhutla } = status
  if (view === 'sky') {
    if (dead(flights)) return { layer: 'flights', title: 'Planes cannot be shown right now', sub: 'The source is not answering' }
    if (flights?.count === undefined) return undefined
    const above = count('satellites')
    const absent = missingText('flights', flights.missing)
    if (flights.count === 0 && absent) return { layer: 'flights', title: 'No planes loaded here yet', sub: absent }
    if (flights.count === 0) return { layer: 'flights', title: 'No planes on this part of the map', sub: 'Zoom out or move the map to find some' }
    return { layer: 'flights', title: `${plural(flights.count, 'plane')} on this map`, lists: true, sub: !above ? 'Pick one to see where it goes' : `${plural(above, 'bright satellite')} above it, pick one to see where it goes` }
  }
  if (view === 'sea') {
    if (dead(ships)) return { layer: 'ships', title: 'Ships cannot be shown right now', sub: 'The source is not answering, the sea is not empty' }
    if (ships?.count === undefined) return undefined
    if (ships.count === 0) return { layer: 'ships', title: 'No ships heard right now', sub: 'Only ships near a listening station are heard, the sea is not empty' }
    return { layer: 'ships', title: `${plural(ships.count, 'ship')} heard near the ports`, lists: true, sub: 'Only ports with a listening station are heard, other waters are not empty' }
  }
  if (view === 'cameras') {
    if (dead(cameras)) return { layer: 'cameras', title: 'Road cameras cannot be shown right now', sub: 'The source is not answering' }
    if (cameras?.count === undefined) return undefined
    if (cameras.count === 0) return { layer: 'cameras', title: 'No road camera is working right now', sub: 'They come back by themselves' }
    return { layer: 'cameras', title: `${plural(cameras.count, 'road camera')} working`, lists: true, sub: missingText('cameras', cameras.missing) ?? 'Yogyakarta, national roads and Singapore' }
  }
  if (view === 'fire') {
    if (dead(karhutla)) return { layer: 'karhutla', title: 'Fires cannot be shown right now', sub: 'The source is not answering, that does not mean there are none' }
    if (karhutla?.count === undefined) return undefined
    return { layer: 'karhutla', lists: karhutla.count > 0, title: karhutla.count === 0 ? 'No forest fires seen today' : `${plural(karhutla.count, 'fire hotspot')} in 24 hours`, sub: [karhutla.note?.split(', ')[1], count('air') === undefined ? undefined : `${formatNumber(count('air')!)} air ${status.air?.note}`].filter(Boolean).join(', ') }
  }
  if (view === 'rain') {
    if (dead(status.reports)) return { layer: 'reports', title: 'Flood reports cannot be shown right now', sub: 'The source is not answering, that does not mean it is dry' }
    const reports = count('reports')
    if (reports === undefined) return undefined
    return { layer: 'reports', title: 'No flood reports in the last 12 hours', sub: `${plural(reports, 'report')} from people in 3 days` }
  }
  return undefined
}
