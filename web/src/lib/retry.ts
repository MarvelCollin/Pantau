const FINAL = new Set([400, 404, 429, 503])

export function shouldRetry(count: number, error: unknown): boolean {
  const { status } = error as { status?: number }
  return !(status && FINAL.has(status)) && count < 2
}
