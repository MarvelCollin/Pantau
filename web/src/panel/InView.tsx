import { useEffect, useState } from 'react'
import { camera } from '../map/camera'
import { itemsInView, type ViewItem } from '../map/inView'
import { useStore } from '../state/store'
import { More } from '../ui/Detail'
import { ListRow } from '../ui/ListRow'
import { LayerMark } from '../ui/Mark'

function Items() {
  const view = useStore((s) => s.view)
  const enabled = useStore((s) => s.enabled)
  const select = useStore((s) => s.select)
  const [items, setItems] = useState<ViewItem[]>([])

  useEffect(() => {
    const read = () => {
      const map = camera.canvasMap
      if (map && document.visibilityState === 'visible') setItems(itemsInView(map))
    }
    read()
    const timer = setInterval(read, 5000)
    return () => clearInterval(timer)
  }, [view, enabled])

  if (items.length === 0) return <p>Nothing is in this part of the map.</p>
  return (
    <ul>
      {items.map((item) => (
        <li key={`${item.layer}:${item.id}`}>
          <ListRow mark={<LayerMark id={item.layer} size={22} />} title={item.title} onClick={() => select({ kind: 'item', layer: item.layer, id: item.id })} />
        </li>
      ))}
    </ul>
  )
}

export function InView() {
  const [open, setOpen] = useState(false)
  return (
    <More label="List what is in view" onToggle={setOpen}>
      {open && <Items />}
    </More>
  )
}
