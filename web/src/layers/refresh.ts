import { queryClient } from '../lib/query'
import type { LayerId } from './registry'

const keys: Partial<Record<LayerId, string[]>> = { weather: ['radar', 'radar-satellite'] }

export function refreshLayer(id: LayerId) {
  for (const key of keys[id] ?? [id]) queryClient.refetchQueries({ queryKey: [key], type: 'active' })
}
