export function focusMap() {
  document.querySelector<HTMLElement>('.maplibregl-canvas')?.focus({ preventScroll: true })
}

export function focusPanel() {
  document.getElementById('panel')?.focus({ preventScroll: true })
}

export function focusTitle() {
  const title = document.querySelector<HTMLElement>('#detail-title, #panel-title')
  if (title) title.focus({ preventScroll: true })
  else focusPanel()
}

export function isFocusLost(): boolean {
  const { activeElement } = document
  return !activeElement || activeElement === document.body || !!activeElement.closest('[inert]')
}

export function closing(close: () => void, land = focusMap): () => void {
  return () => {
    close()
    land()
  }
}
