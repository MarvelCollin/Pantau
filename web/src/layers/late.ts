import type { LayerStatus } from '../state/store'
import type { LayerId } from './registry'

const PLANES_LATE_MS = 90_000

export function isLate(layer: LayerId, status: LayerStatus | undefined, now: number): boolean {
  if (!status?.fetchedAt) return false
  return status.state === 'stale' || status.state === 'error' || (layer === 'flights' && now - status.fetchedAt > PLANES_LATE_MS)
}
