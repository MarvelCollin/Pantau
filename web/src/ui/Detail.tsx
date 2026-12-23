import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowClockwise, ArrowSquareOut, CaretDown } from '@phosphor-icons/react'
import { lookOf, type Traits } from '../layers/looks'
import { refreshLayer } from '../layers/refresh'
import { layerInfo, type LayerId } from '../layers/registry'
import { formatAgo } from '../lib/format'
import { setTitle } from '../lib/pageTitle'
import { SIDE_PANEL, useMedia } from '../lib/useMedia'
import { useStore } from '../state/store'
import { Mark } from './Mark'
import styles from './Detail.module.css'

export function DetailHeader({ layer, traits, title, subtitle, glance, kind }: { layer: LayerId; traits?: Traits; title: ReactNode; subtitle?: ReactNode; glance?: string; kind?: string }) {
  const side = useMedia(SIDE_PANEL)
  const small = useStore((s) => s.detent === 'peek') && !side
  const line = (small && glance) || subtitle
  const label = kind ?? layerInfo(layer).one
  useEffect(() => {
    if (typeof title === 'string') return setTitle('page', `${title}, ${label.toLowerCase()} | Pantau`)
  }, [title, label])

  return (
    <header className={styles.header} data-peek>
      <p className={styles.kind}>
        <Mark {...lookOf(layer, traits)} size={20} />
        {label}
      </p>
      <h2 className={styles.title} id="detail-title" tabIndex={-1}>
        {title}
      </h2>
      {line && <p className={styles.subtitle}>{line}</p>}
    </header>
  )
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, value]) => value !== undefined && value !== null && value !== '')
  if (shown.length === 0) return null
  return (
    <dl className={styles.facts}>
      {shown.map(([label, value]) => (
        <div key={label} className={styles.fact}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Lead({ value, unit, label, tone }: { value: ReactNode; unit?: string; label?: ReactNode; tone?: string }) {
  return (
    <p className={styles.lead}>
      <span className={`num ${styles.leadValue}`}>
        {tone && <span className={styles.swatch} style={{ background: tone }} aria-hidden="true" />}
        {value}
        {unit && <span className={styles.leadUnit}> {unit}</span>}
      </span>
      {label && <span className={styles.leadLabel}>{label}</span>}
    </p>
  )
}

export interface Stat {
  label: string
  value: ReactNode
  unit?: string
  sub?: ReactNode
}

export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl className={styles.stats}>
      {items.map((s) => (
        <div key={s.label} className={styles.stat}>
          <dt>{s.label}</dt>
          <dd>
            <span className={`num ${styles.statValue}`}>
              {s.value}
              {s.unit && <span className={styles.statUnit}> {s.unit}</span>}
            </span>
            {s.sub && <span className={`num ${styles.statSub}`}>{s.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>
}

export function ActionButton({ children, onClick, pressed, primary }: { children: ReactNode; onClick: () => void; pressed?: boolean; primary?: boolean }) {
  return (
    <button type="button" className={styles.action} data-primary={primary} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  )
}

export function NewTabNote() {
  return <span className="sr-only">, opens in a new tab</span>
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className={styles.external} href={href} target="_blank" rel="noreferrer noopener">
      {children}
      <ArrowSquareOut size={16} weight="bold" aria-hidden="true" />
      <NewTabNote />
    </a>
  )
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      {title && <h3 className={styles.heading}>{title}</h3>}
      {children}
    </section>
  )
}

export function Notice({ children, tone }: { children: ReactNode; tone?: 'danger' }) {
  return (
    <p className={styles.notice} data-tone={tone} role="status">
      {children}
    </p>
  )
}

export function Prose({ children, lang }: { children: ReactNode; lang?: string }) {
  return (
    <p className={styles.prose} lang={lang}>
      {children}
    </p>
  )
}

export function More({ id, label, children, open, onToggle }: { id?: string; label: string; children: ReactNode; open?: boolean; onToggle?: (open: boolean) => void }) {
  return (
    <details id={id} className={styles.more} open={open} onToggle={(e) => onToggle?.(e.currentTarget.open)}>
      <summary>
        {label}
        <CaretDown size={16} weight="bold" aria-hidden="true" />
      </summary>
      <div className={styles.moreBody}>{children}</div>
    </details>
  )
}

const SLOW_PHOTO_MS = 6000
const LOST_PHOTO_MS = 45_000

export function Photo({ src, alt, width, height, credit, from }: { src: string; alt: string; width: number; height: number; credit?: ReactNode; from?: string }) {
  const [state, setState] = useState<'loading' | 'slow' | 'ready' | 'failed'>('loading')
  const figure = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = figure.current
    if (!el) return
    const timers: number[] = []
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      watcher.disconnect()
      timers.push(window.setTimeout(() => setState((s) => (s === 'loading' ? 'slow' : s)), SLOW_PHOTO_MS))
      timers.push(window.setTimeout(() => setState((s) => (s === 'ready' ? s : 'failed')), LOST_PHOTO_MS))
    })
    watcher.observe(el)
    return () => {
      watcher.disconnect()
      timers.forEach(clearTimeout)
    }
  }, [])

  if (state === 'failed') return from ? <p className={styles.waitNote}>The photo from {from} did not load.</p> : null
  return (
    <figure ref={figure} className={styles.photo} data-state={state === 'slow' ? 'loading' : state}>
      {state === 'slow' && <p className={styles.slow}>The photo is still loading{from ? ` from ${from}` : ''}</p>}
      <img className={state === 'loading' ? 'skeleton' : undefined} src={src} alt={alt} width={width} height={height} loading="lazy" onLoad={() => setState('ready')} onError={() => setState('failed')} />
      {credit && <figcaption>{credit}</figcaption>}
    </figure>
  )
}

export function RetryButton({ layer }: { layer: LayerId }) {
  return (
    <button type="button" className={styles.action} onClick={() => refreshLayer(layer)}>
      <ArrowClockwise size={18} weight="bold" aria-hidden="true" />
      Try again
    </button>
  )
}

export function StaleNote({ layer }: { layer: LayerId }) {
  const status = useStore((s) => s.status[layer])
  if (!status?.fetchedAt || (status.state !== 'stale' && status.state !== 'error')) return null
  return <Notice>{status.state === 'error' ? 'The source is not answering' : 'The source is late'}. This is from {formatAgo(status.fetchedAt)}.</Notice>
}

export function Gone({ layer, loading, what }: { layer: LayerId; loading?: boolean; what?: string }) {
  const state = useStore((s) => s.status[layer]?.state)
  if (state === 'error' || state === 'needs_key')
    return (
      <>
        <DetailHeader layer={layer} title="Source not answering" />
        <Prose>{layerInfo(layer).label} cannot be loaded right now. Pantau keeps trying in the background.</Prose>
        <Actions>
          <RetryButton layer={layer} />
        </Actions>
      </>
    )
  if (loading ?? (state === 'loading' || state === 'idle' || state === undefined))
    return (
      <>
        <DetailHeader layer={layer} title="Loading" />
        <span className={`skeleton ${styles.wait}`} />
        <span className={`skeleton ${styles.wait}`} />
      </>
    )
  return (
    <>
      <DetailHeader layer={layer} title="No longer listed" />
      <Prose>{what ?? 'The source stopped listing this item. Pick another one on the map.'}</Prose>
    </>
  )
}
