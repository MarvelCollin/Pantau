import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { sleep } from './time.js'

const FAR_CONNECT_MS = 2000
setDefaultAutoSelectFamilyAttemptTimeout(FAR_CONNECT_MS)

const USER_AGENT = 'pantau/1.0 (+https://github.com/MarvelCollin/Pantau)'

export class UpstreamError extends Error {
  constructor(
    readonly source: string,
    readonly status: number,
    readonly retryAfterSec?: number,
  ) {
    super(`${source} responded ${status}`)
  }
}

export class UnknownItemError extends UpstreamError {
  constructor(source: string) {
    super(source, 404)
  }
}

export interface FetchOptions {
  timeoutMs?: number
  headers?: Record<string, string>
  retry?: boolean
}

export interface RetryOptions {
  budgetMs: number
  retries?: number
  now?: () => number
  pause?: (ms: number) => Promise<void>
  random?: () => number
}

const MIN_ATTEMPT_MS = 1000
const PAUSE_MS = 200
const JITTER_MS = 400

function isTransient(error: unknown): error is UpstreamError {
  return error instanceof UpstreamError && error.status >= 500
}

export async function withRetry<T>(run: (leftMs: number) => Promise<T>, options: RetryOptions): Promise<T> {
  const { budgetMs, retries = 1, now = Date.now, pause = sleep, random = Math.random } = options
  const deadline = now() + budgetMs
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(deadline - now())
    } catch (error) {
      if (attempt >= retries || !isTransient(error)) throw error
      const wait = Math.max(PAUSE_MS + random() * JITTER_MS, (error.retryAfterSec ?? 0) * 1000)
      if (deadline - now() - wait < MIN_ATTEMPT_MS) throw error
      await pause(wait)
    }
  }
}

async function attemptText(source: string, url: string, timeoutMs: number, headers?: Record<string, string>): Promise<string> {
  let res: Response
  try {
    res = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: '*/*', ...headers },
      signal: AbortSignal.timeout(Math.ceil(timeoutMs)),
    })
  } catch {
    throw new UpstreamError(source, 504)
  }
  if (!res.ok) throw new UpstreamError(source, res.status, retryAfter(res.headers.get('retry-after')) ?? rateLimitReset(res))
  try {
    return await res.text()
  } catch {
    throw new UpstreamError(source, 504)
  }
}

export function fetchText(source: string, url: string, options: FetchOptions = {}): Promise<string> {
  return withRetry((leftMs) => attemptText(source, url, leftMs, options.headers), {
    budgetMs: options.timeoutMs ?? 8000,
    retries: options.retry === false ? 0 : 1,
  })
}

function retryAfter(value: string | null): number | undefined {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds)
  const at = Date.parse(value)
  return Number.isNaN(at) ? undefined : Math.max(0, (at - Date.now()) / 1000)
}

function rateLimitReset(res: Response): number | undefined {
  if (res.status !== 429) return undefined
  const seconds = Number(res.headers.get('x-ratelimit-reset'))
  return Number.isFinite(seconds) && seconds > 0 && seconds < 1e9 ? seconds : undefined
}

export async function fetchJson<T>(source: string, url: string, options: FetchOptions = {}): Promise<T> {
  const text = await fetchText(source, url, { ...options, headers: { accept: 'application/json', ...options.headers } })
  try {
    return JSON.parse(text) as T
  } catch {
    throw new UpstreamError(source, 502)
  }
}

export function round(value: number, digits = 4): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}
