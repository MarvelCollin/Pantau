export type PlayState = 'loading' | 'waiting' | 'playing' | 'failed'

const PLAYING = 1
const ENDED = 0
const CHANNEL = 'widget'

interface PlayerMessage {
  event?: string
  info?: number | { playerState?: number; videoData?: { errorCode?: string | null } } | null
}

export function withEvents(url: string, origin: string): string {
  const next = new URL(url)
  next.searchParams.set('enablejsapi', '1')
  next.searchParams.set('origin', origin)
  return next.href
}

export function subscriptions(id: string): string[] {
  const listen = { event: 'listening', id, channel: CHANNEL }
  const ask = (name: string) => ({ event: 'command', func: 'addEventListener', args: [name], id, channel: CHANNEL })
  return [listen, ask('onStateChange'), ask('onError')].map((message) => JSON.stringify(message))
}

function read(data: unknown): PlayerMessage {
  try {
    return typeof data === 'string' ? ((JSON.parse(data) as PlayerMessage | null) ?? {}) : {}
  } catch {
    return {}
  }
}

export function playStateFrom(data: unknown): 'ready' | 'playing' | 'failed' | undefined {
  const { event, info } = read(data)
  if (event === 'onError') return 'failed'
  if (event === 'onReady') return 'ready'
  const state = event === 'onStateChange' ? info : typeof info === 'object' ? info?.playerState : undefined
  if (state === PLAYING) return 'playing'
  if (state === ENDED) return 'failed'
  return typeof info === 'object' && info?.videoData?.errorCode ? 'failed' : undefined
}
