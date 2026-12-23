import { useState } from 'react'
import { Check, ShareNetwork, X } from '@phosphor-icons/react'
import { layerModules } from '../layers/modules'
import { references } from '../layers/references'
import type { LayerId } from '../layers/registry'
import { PointWeather } from '../layers/weather'
import { formatAgo } from '../lib/format'
import { pageTitle } from '../lib/pageTitle'
import { useNow } from '../lib/useNow'
import { useStore, type Selection } from '../state/store'
import { NewTabNote } from '../ui/Detail'
import styles from './Panel.module.css'

function Source({ layer }: { layer: LayerId | 'point' }) {
  const now = useNow(10_000)
  const fetchedAt = useStore((s) => (layer === 'point' ? undefined : s.status[layer]?.fetchedAt))
  return (
    <p className={styles.source}>
      Data from{' '}
      {references[layer].map((r, i, all) => (
        <span key={r.name}>
          {i > 0 && (i === all.length - 1 ? ' and ' : ', ')}
          <a href={r.url} target="_blank" rel="noreferrer noopener">
            {r.name}
            <NewTabNote />
          </a>
        </span>
      ))}
      {fetchedAt ? `, updated ${formatAgo(fetchedAt, now)}` : ''}.
    </p>
  )
}

function ShareButton() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const share = async () => {
    const data = { title: pageTitle(), url: location.href }
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.(data)) {
      await navigator.share(data).catch(() => undefined)
      return
    }
    try {
      await navigator.clipboard.writeText(location.href)
      setState('copied')
    } catch {
      setState('failed')
    }
    setTimeout(() => setState('idle'), 2500)
  }
  return (
    <>
      <button type="button" className={styles.round} onClick={share} aria-label="Share a link to this">
        {state === 'copied' ? <Check size={20} weight="bold" aria-hidden="true" /> : <ShareNetwork size={20} weight="bold" aria-hidden="true" />}
      </button>
      <span className={state === 'idle' ? 'sr-only' : styles.said} role="status">
        {state === 'copied' ? 'Link copied' : state === 'failed' ? 'Copy the address of this page to share it' : ''}
      </span>
    </>
  )
}

export function DetailPage({ selection }: { selection: NonNullable<Selection> }) {
  const select = useStore((s) => s.select)
  useNow(10_000)
  const Detail = selection.kind === 'item' ? layerModules[selection.layer].Detail : null

  return (
    <div className={styles.detail}>
      <div className={styles.tools}>
        <ShareButton />
        <button type="button" className={styles.round} onClick={() => select(null)} aria-label="Close">
          <X size={20} weight="bold" aria-hidden="true" />
        </button>
      </div>
      {Detail && selection.kind === 'item' ? <Detail id={selection.id} /> : selection.kind === 'point' ? <PointWeather lat={selection.lat} lon={selection.lon} /> : null}
      <Source layer={selection.kind === 'item' ? selection.layer : 'point'} />
    </div>
  )
}
