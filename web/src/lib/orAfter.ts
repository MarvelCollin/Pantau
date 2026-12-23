export function orAfter<T>(first: Promise<T>, second: () => Promise<T>, patienceMs: number, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    let failed = 0
    let started = false
    const fail = (error: unknown) => {
      failed++
      if (failed === 2 || signal.aborted) reject(error)
    }
    const startSecond = () => {
      clearTimeout(timer)
      if (started || signal.aborted) return
      started = true
      second().then(resolve, fail)
    }
    const timer = setTimeout(startSecond, patienceMs)
    first.then(
      (value) => {
        clearTimeout(timer)
        started = true
        resolve(value)
      },
      (error) => {
        fail(error)
        startSecond()
      },
    )
  })
}
