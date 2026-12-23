import { GlobeHemisphereEast } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../lib/motion'
import type { LayerId } from '../layers/registry'
import { matchingView, views, type ViewId } from '../layers/views'
import { INDONESIA, camera } from '../map/camera'
import { useStore } from '../state/store'
import { LayerMark } from './Mark'
import styles from './ViewChips.module.css'

export function ViewChips() {
  const enabled = useStore((s) => s.enabled)
  const setLayers = useStore((s) => s.setLayers)
  const current = matchingView(enabled)
  const row = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const strip = row.current
    const chip = strip?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!strip || !chip) return
    strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [current])

  const pick = (id: ViewId, layers: LayerId[]) => {
    const again = current === id
    if (!again) setLayers(layers)
    if (again || camera.strayed) camera.fit(INDONESIA)
  }

  return (
    <div ref={row} className={styles.chips} role="group" aria-label="What the map shows" onFocus={(e) => e.target.scrollIntoView({ inline: 'nearest', block: 'nearest' })}>
      {views.map((v) => (
        <button key={v.id} type="button" className={styles.chip} aria-pressed={current === v.id} onClick={() => pick(v.id, v.layers)}>
          {v.glyph === 'overview' ? <GlobeHemisphereEast size={18} weight="fill" aria-hidden="true" /> : <LayerMark id={v.glyph} size={18} />}
          {v.label}
        </button>
      ))}
    </div>
  )
}
