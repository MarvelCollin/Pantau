import { layerInfo } from '../layers/registry'
import { selectionKey, useStore, type Selection } from '../state/store'
import { camera, type LonLat } from './camera'

const POINT_ZOOM = 8

export function settle(selection: NonNullable<Selection>, at: LonLat) {
  const arrival = useStore.getState().arrived(selectionKey(selection))
  if (!arrival) {
    camera.track(at)
    return
  }
  if (arrival.zoom === undefined) {
    camera.reveal(at)
    return
  }
  const fallback = selection.kind === 'item' ? layerInfo(selection.layer).focusZoom : POINT_ZOOM
  const zoom = arrival.zoom < 0 ? fallback : arrival.zoom
  if (camera.zoom >= zoom && camera.shows(at)) camera.reveal(at)
  else camera.go(at, zoom)
}
