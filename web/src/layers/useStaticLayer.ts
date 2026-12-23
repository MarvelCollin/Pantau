import { useQuery } from '@tanstack/react-query'
import { getEnvelope, type Envelope } from '../lib/api'
import { orAfter } from '../lib/orAfter'

const RETRY_MS = 45_000
const PARTIAL_MS = 5 * 60_000
const PATIENCE_MS = 6000

interface Options {
  key: string
  path: string
  enabled: boolean
  staleMs: number
  pollMs?: number
  persist?: boolean
  fallback?: (signal: AbortSignal) => Promise<Envelope<unknown>>
}

export function useEnvelope<T>({ key, path, enabled, staleMs, pollMs, persist = true, fallback }: Options) {
  return useQuery({
    queryKey: [key],
    queryFn: ({ signal }) => {
      const first = getEnvelope<T>(path, signal)
      return fallback ? orAfter(first, () => fallback(signal) as Promise<Envelope<T>>, PATIENCE_MS, signal) : first
    },
    enabled,
    staleTime: staleMs,
    refetchInterval: (query) => {
      if (query.state.data?.stale || query.state.status === 'error') return Math.min(RETRY_MS, pollMs ?? RETRY_MS)
      return query.state.data?.missing?.length ? Math.min(PARTIAL_MS, pollMs ?? PARTIAL_MS) : pollMs
    },
    meta: { persist },
  })
}
