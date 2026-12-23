import { SIDE_PANEL, useMedia } from '../lib/useMedia'
import { useStore } from '../state/store'

export function useCovered(): { map: boolean; controls: boolean } {
  const side = useMedia(SIDE_PANEL)
  const cover = useStore((s) => (s.searching ? 'whole' : s.cover))
  return { map: !side && cover === 'whole', controls: !side && cover !== 'low' }
}
