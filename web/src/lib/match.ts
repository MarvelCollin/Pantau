export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  let before: number[] = []
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1)
      row.push(cost)
    }
    before = previous
    previous = row
  }
  return previous[b.length]
}

function allowance(length: number): number {
  if (length < 4) return 0
  return length < 8 ? 1 : 2
}

function wordScore(token: string, words: string[]): number {
  let best = 0
  for (const word of words) {
    if (word === token) return 1
    if (word.startsWith(token)) best = Math.max(best, 0.9)
    else {
      const limit = allowance(token.length)
      if (limit === 0 || word[0] !== token[0]) continue
      const whole = editDistance(token, word, limit)
      const start = token.length >= 6 && word.length > token.length ? editDistance(token, word.slice(0, token.length), limit) : limit + 1
      const gap = Math.min(whole, start)
      if (gap <= limit) best = Math.max(best, 0.7 - gap * 0.1)
    }
  }
  return best
}

export function matchScore(query: string, text: string | undefined): number {
  if (!text) return 0
  const q = fold(query)
  const t = fold(text)
  if (!q || !t) return 0
  if (t === q) return 100
  if (t.startsWith(q)) return 92
  const words = t.split(' ')
  let total = 0
  const tokens = q.split(' ')
  for (const token of tokens) {
    const score = wordScore(token, words)
    if (score === 0) return 0
    total += score
  }
  return 85 * (total / tokens.length)
}

export function bestScore(query: string, texts: (string | undefined)[]): number {
  return Math.max(0, ...texts.map((t) => matchScore(query, t)))
}
