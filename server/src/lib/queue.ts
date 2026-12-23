export interface LimitOptions {
  urgent?: boolean
  maxWaitMs?: number
}

export type Limiter = <T>(job: () => Promise<T>, options?: LimitOptions) => Promise<T>

export class QueueFullError extends Error {
  constructor() {
    super('waited too long for a free slot')
  }
}

function waitForTurn(queue: (() => void)[], maxWaitMs?: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: NodeJS.Timeout | undefined
    const start = () => {
      clearTimeout(timer)
      resolve()
    }
    queue.push(start)
    if (maxWaitMs === undefined) return
    timer = setTimeout(() => {
      queue.splice(queue.indexOf(start), 1)
      reject(new QueueFullError())
    }, maxWaitMs)
  })
}

export function createLimiter(max: number): Limiter {
  const urgentQueue: (() => void)[] = []
  const normalQueue: (() => void)[] = []
  let active = 0

  return async (job, options = {}) => {
    if (active < max) active++
    else await waitForTurn(options.urgent ? urgentQueue : normalQueue, options.maxWaitMs)
    try {
      return await job()
    } finally {
      const next = urgentQueue.shift() ?? normalQueue.shift()
      if (next) next()
      else active--
    }
  }
}
