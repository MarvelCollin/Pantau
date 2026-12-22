export type Limiter = <T>(job: () => Promise<T>, options?: { urgent?: boolean }) => Promise<T>

export function createLimiter(max: number): Limiter {
  const urgentQueue: (() => void)[] = []
  const normalQueue: (() => void)[] = []
  let active = 0

  return async (job, options = {}) => {
    if (active < max) active++
    else await new Promise<void>((resolve) => (options.urgent ? urgentQueue : normalQueue).push(resolve))
    try {
      return await job()
    } finally {
      const next = urgentQueue.shift() ?? normalQueue.shift()
      if (next) next()
      else active--
    }
  }
}
