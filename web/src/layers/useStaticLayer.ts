import { useQuery } from '@tanstack/react-query'
import { getEnvelope, type Envelope } from '../lib/api'

const RETRY_MS = 45_000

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
    queryFn: ({ signal }) =>
      getEnvelope<T>(path, signal).catch((error) => {
        if (!fallback || signal.aborted) throw error
        return fallback(signal) as Promise<Envelope<T>>
      }),
    enabled,
    staleTime: staleMs,
    refetchInterval: (query) => (query.state.data?.stale || query.state.status === 'error' ? Math.min(RETRY_MS, pollMs ?? RETRY_MS) : pollMs),
    meta: { persist },
  })
}
