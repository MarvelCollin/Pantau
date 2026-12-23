const AT_ONCE = 3

export function framesNeeded(current: number, count: number, playing: boolean, shown: number, isReady: (i: number) => boolean = () => false): Set<number> {
  const needed = new Set([current])
  if (playing) {
    let loading = isReady(current) ? 0 : 1
    for (let step = 1; step < count; step++) {
      const i = (current + step) % count
      if (isReady(i)) needed.add(i)
      else if (loading < AT_ONCE) {
        needed.add(i)
        loading++
      }
    }
  }
  if (shown >= 0 && shown < count) needed.add(shown)
  return needed
}
