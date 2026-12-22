import type { ReactNode } from 'react'
import type { LayerId } from '../layers/registry'
import { useStore } from '../state/store'
import { Section } from './Detail'
import { ListRow } from './ListRow'

export interface NearbyItem {
  id: string
  label: ReactNode
  sub: ReactNode
}

export function Nearby({ title, layer, items, empty }: { title: string; layer: LayerId; items: NearbyItem[]; empty?: string }) {
  const select = useStore((s) => s.select)
  if (items.length === 0 && !empty) return null
  return (
    <Section title={title}>
      {items.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <ListRow title={item.label} sub={item.sub} onClick={() => select({ kind: 'item', layer, id: item.id })} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
