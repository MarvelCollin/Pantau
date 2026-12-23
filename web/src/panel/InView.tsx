import { useEffect, useState } from 'react'
import { camera } from '../map/camera'
import { layerInfo } from '../layers/registry'
import { groupsInView, type ViewGroup } from '../map/inView'
import { matchingView } from '../layers/views'
import type { Camera } from '../layers/cameras'
import type { Envelope } from '../lib/api'
import { queryClient } from '../lib/query'
import { mainLayer } from '../now/leads'
import { useStore } from '../state/store'
import { More } from '../ui/Detail'
import { ListRow } from '../ui/ListRow'
import { LayerMark } from '../ui/Mark'
import { useOpen } from './memory'
import { nearFirst } from './nearFirst'
import styles from './Home.module.css'

const SHORT = 5

function Group({ group }: { group: ViewGroup }) {
  const select = useStore((s) => s.select)
  const [all, setAll] = useOpen(`view:${group.layer}`)
  const items = all ? group.items : group.items.slice(0, SHORT)
  return (
    <section aria-label={layerInfo(group.layer).label}>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <ListRow mark={<LayerMark id={item.layer} size={22} color={item.level ? `var(--lvl-${item.level})` : undefined} />} title={item.title} onClick={() => select({ kind: 'item', layer: item.layer, id: item.id })} />
          </li>
        ))}
      </ul>
      {group.items.length > SHORT && (
        <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show ${group.items.length - items.length} more`}, {layerInfo(group.layer).label.toLowerCase()}
        </button>
      )}
    </section>
  )
}

function Items() {
  const view = useStore((s) => s.view)
  const enabled = useStore((s) => s.enabled)
  const [groups, setGroups] = useState<ViewGroup[]>()

  useEffect(() => {
    const shown = matchingView(enabled)
    const read = () => {
      const map = camera.canvasMap
      if (!map || document.visibilityState !== 'visible') return
      const { lng, lat } = map.getCenter()
      const cameras = queryClient.getQueryData<Envelope<Camera[]>>(['cameras'])?.items ?? []
      setGroups(groupsInView(map, shown ? mainLayer[shown] : undefined).map((g) => (g.layer === 'cameras' ? { ...g, items: nearFirst(g.items, cameras, [lng, lat]) } : g)))
    }
    read()
    const timer = setInterval(read, 5000)
    return () => clearInterval(timer)
  }, [view, enabled])

  if (!groups) return null
  if (groups.length === 0) return <p>Nothing is in this part of the map.</p>
  return (
    <>
      {groups.map((group) => (
        <Group key={group.layer} group={group} />
      ))}
    </>
  )
}

export function InView() {
  const [open, setOpen] = useOpen('view')
  return (
    <More id="in-view" label="List what is in view" open={open} onToggle={setOpen}>
      {open && <Items />}
    </More>
  )
}
