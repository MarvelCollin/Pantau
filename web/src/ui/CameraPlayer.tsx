import { useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getEnvelope } from '../lib/api'
import { queryClient } from '../lib/query'
import { NewTabNote } from './Detail'
import { playStateFrom, subscriptions, withEvents, type PlayState } from './youtube'
import styles from './CameraPlayer.module.css'

export type { PlayState }

interface Stream {
  kind: 'hls' | 'youtube' | 'image' | 'page'
  url: string
}

const GIVE_UP_MS = 20_000
const PRESS_PLAY_MS = 6000

type SetPlay = Dispatch<SetStateAction<PlayState>>

function YoutubeVideo({ url, title, visible, onState }: { url: string; title: string; visible: boolean; onState: SetPlay }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const id = useId()
  const src = withEvents(url, location.origin)

  useEffect(() => {
    let patience = 0
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      const next = playStateFrom(event.data)
      if (next === 'ready') patience = window.setTimeout(() => onState((s) => (s === 'loading' ? 'waiting' : s)), PRESS_PLAY_MS)
      else if (next) onState(next)
    }
    window.addEventListener('message', onMessage)
    return () => {
      clearTimeout(patience)
      window.removeEventListener('message', onMessage)
    }
  }, [src, onState])

  return (
    <iframe
      ref={frame}
      className={styles.media}
      data-ready={visible}
      src={src}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      onLoad={() => subscriptions(id).forEach((message) => frame.current?.contentWindow?.postMessage(message, new URL(src).origin))}
    />
  )
}

function HlsVideo({ url, title, controls, onState }: { url: string; title: string; controls: boolean; onState: SetPlay }) {
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const el = video.current
    if (!el) return
    let destroyed = false
    let cleanup = () => {}
    const playing = () => onState('playing')
    const failed = () => onState('failed')
    el.muted = true
    el.addEventListener('playing', playing)
    el.addEventListener('loadeddata', playing)
    el.addEventListener('error', failed)

    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = url
      el.play().catch(() => undefined)
    } else {
      import('hls.js/dist/hls.light.mjs')
        .then(({ default: Hls }) => {
          if (destroyed) return
          if (!Hls.isSupported()) return failed()
          const hls = new Hls({ lowLatencyMode: true, maxBufferLength: 10, backBufferLength: 0 })
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal) failed()
          })
          hls.loadSource(url)
          hls.attachMedia(el)
          el.play().catch(() => undefined)
          cleanup = () => hls.destroy()
        })
        .catch(() => {
          if (!destroyed) failed()
        })
    }

    return () => {
      destroyed = true
      el.removeEventListener('playing', playing)
      el.removeEventListener('loadeddata', playing)
      el.removeEventListener('error', failed)
      cleanup()
      el.removeAttribute('src')
      el.load()
    }
  }, [url, onState])

  return <video ref={video} className={styles.media} muted playsInline autoPlay controls={controls} aria-label={title} />
}

interface Props {
  id: string
  title: string
  online: boolean
  image?: string
  page?: string
  stream?: string
  onStateChange?: (state: PlayState) => void
}

function Player({ id, title, online, image, page, stream: direct, onStateChange, onRetry }: Props & { onRetry: () => void }) {
  const [state, setState] = useState<PlayState>('loading')
  const { data, isError } = useQuery({
    queryKey: ['stream', id],
    queryFn: ({ signal }) => getEnvelope<Stream>(`/api/cameras/stream?id=${encodeURIComponent(id)}`, signal),
    enabled: online && !image && !direct,
    staleTime: 3 * 3600_000,
    meta: { persist: true },
  })

  const stream: Stream | undefined = image ? { kind: 'image', url: image } : direct ? { kind: 'hls', url: direct } : data?.items
  const [tried, setTried] = useState(stream?.url)
  if (tried !== stream?.url) {
    setTried(stream?.url)
    if (state === 'failed') setState('loading')
  }

  useEffect(() => {
    if (!online) return
    const watchdog = setTimeout(() => setState((s) => (s === 'loading' ? 'failed' : s)), GIVE_UP_MS)
    return () => clearTimeout(watchdog)
  }, [online, tried])

  const failed = (isError && !data) || state === 'failed' || stream?.kind === 'page'
  const ready = state === 'playing'

  useEffect(() => onStateChange?.(failed ? 'failed' : state), [failed, state, onStateChange])

  if (!online || failed)
    return (
      <div className={styles.failed} role="status">
        <p>{online ? 'This camera is not sending a picture right now. Public cameras often drop out for a while.' : 'The operator lists this camera as offline.'}</p>
        {online && (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        )}
        {!online && page && (
          <a href={page} target="_blank" rel="noreferrer noopener">
            Look on the operator page
            <NewTabNote />
          </a>
        )}
      </div>
    )

  return (
    <figure className={styles.frame}>
      <div className={styles.stage}>
        {stream?.kind === 'image' && (
          <img className={styles.media} data-ready={ready} src={stream.url} alt={`Latest picture from ${title}`} width={640} height={360} onLoad={() => setState('playing')} onError={() => setState('failed')} />
        )}
        {stream?.kind === 'youtube' && (
          <YoutubeVideo url={stream.url} title={`Video from ${title}`} visible={ready || state === 'waiting'} onState={setState} />
        )}
        {stream?.kind === 'hls' && <HlsVideo url={stream.url} title={`Live video from ${title}`} controls={ready} onState={setState} />}
        {state === 'loading' && (
          <span className={styles.connecting} role="status">
            Connecting to the camera
          </span>
        )}
      </div>
      {state === 'waiting' && <figcaption className={styles.caption}>The video has not started. Press play if you see a button.</figcaption>}
      {ready && <figcaption className={styles.caption}>{stream?.kind === 'image' ? 'Picture, a few minutes old at most' : 'Live video, without sound'}</figcaption>}
    </figure>
  )
}

export function CameraPlayer(props: Props) {
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    queryClient.removeQueries({ queryKey: ['stream', props.id] })
    setAttempt((n) => n + 1)
  }
  return <Player key={`${props.id}-${attempt}`} {...props} onRetry={retry} />
}
