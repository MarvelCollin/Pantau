import { useEffect } from 'react'
import { ApiError } from '../lib/api'
import { useNow } from '../lib/useNow'
import { useStore, type LayerState } from '../state/store'
import type { LayerId } from './registry'

const ERROR_GRACE_MS = 10 * 60_000

interface Options {
  count?: number
  note?: string
  staleAfterMs: number
}

export interface StatusSource {
  data?: { fetchedAt: number; missing?: string[] }
  isError: boolean
  error: unknown
}

export function useLayerStatus(id: LayerId, on: boolean, query: StatusSource, { count, note, staleAfterMs }: Options) {
  const setStatus = useStore((s) => s.setStatus)
  const now = useNow(30_000)
  const fetchedAt = query.data?.fetchedAt
  const missing = query.data?.missing
  const code = query.error instanceof ApiError ? query.error.code : undefined

  useEffect(() => {
    const state = (): LayerState => {
      if (!on) return 'idle'
      if (code === 'needs_key' && !fetchedAt) return 'needs_key'
      if (!fetchedAt) return query.isError ? 'error' : 'loading'
      if (query.isError && now - fetchedAt > Math.min(staleAfterMs, ERROR_GRACE_MS)) return 'error'
      return now - fetchedAt > staleAfterMs ? 'stale' : 'ready'
    }
    setStatus(id, { state: state(), count, note, fetchedAt, missing })
  }, [id, on, fetchedAt, query.isError, code, count, note, missing, staleAfterMs, now, setStatus])
}
