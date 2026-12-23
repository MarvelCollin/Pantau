import { isLate } from '../layers/late.ts'
import { missingText } from '../layers/missing.ts'
import type { LayerId } from '../layers/registry'
import { formatAgo, formatNumber } from '../lib/format.ts'
import type { LayerStatus } from '../state/store'

export interface StatusText {
  text: string
  trouble?: boolean
}

export function statusText(layer: LayerId, status: LayerStatus | undefined, online: boolean, now: number): StatusText {
  if (!status || status.state === 'loading' || status.state === 'idle') return { text: online ? 'Loading' : 'Needs a connection' }
  if (status.state === 'needs_key') return { text: 'Not available right now', trouble: true }
  if (status.state === 'error' && !status.fetchedAt) return { text: 'The source is not answering, so nothing is shown', trouble: true }
  const late = isLate(layer, status, now)
  if (late && status.count === 0) return { text: `Late, the last answer is from ${formatAgo(status.fetchedAt!, now)}`, trouble: true }
  const count = status.count === undefined ? (status.note ?? 'On') : `${formatNumber(status.count)} ${status.note ?? 'shown'}`
  if (late) return { text: `${count}. Late, from ${formatAgo(status.fetchedAt!, now)}`, trouble: true }
  return { text: [count, missingText(layer, status.missing)].filter(Boolean).join('. ') }
}
