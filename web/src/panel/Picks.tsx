import { X } from '@phosphor-icons/react'
import { layerInfo } from '../layers/registry'
import { useStore, type Pick } from '../state/store'
import { ListRow } from '../ui/ListRow'
import { LayerMark, Mark } from '../ui/Mark'
import type { Shape } from '../map/shapes'
import { formatAgo } from '../lib/format'
import styles from './Panel.module.css'

function words({ title, layer, at }: Pick) {
  if (at) return { title, sub: `Citizen report, ${formatAgo(at)}` }
  const [name, ...rest] = title.split(', ')
  const kind = layerInfo(layer).one
  return { title: name, sub: rest.length > 0 ? `${kind}, ${rest.join(', ')}` : kind }
}

export function Picks() {
  const picks = useStore((s) => s.picks)
  const select = useStore((s) => s.select)
  return (
    <>
      <header className={styles.head} data-peek>
        <h2 id="panel-title" tabIndex={-1}>
          {picks.length} things here
        </h2>
        <button type="button" className={styles.round} data-end onClick={() => select(null)} aria-label="Close this list">
          <X size={20} weight="bold" aria-hidden="true" />
        </button>
      </header>
      <ul>
        {picks.map((p) => (
          <li key={`${p.layer}:${p.id}`}>
            <ListRow mark={p.shape ? <Mark shape={p.shape as Shape} color={`var(--c-${p.layer})`} size={28} /> : <LayerMark id={p.layer} size={28} color={p.level ? `var(--lvl-${p.level})` : undefined} />} {...words(p)} onClick={() => select({ kind: 'item', layer: p.layer, id: p.id })} />
          </li>
        ))}
      </ul>
    </>
  )
}
