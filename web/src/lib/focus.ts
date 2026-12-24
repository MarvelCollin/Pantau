export function focusMap() {
  document.querySelector<HTMLElement>('.maplibregl-canvas')?.focus({ preventScroll: true })
}

export function focusPanel() {
  document.getElementById('panel')?.focus({ preventScroll: true })
}

export function closing(close: () => void, land = focusMap): () => void {
  return () => {
    close()
    land()
  }
}
