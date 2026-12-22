const original = document.title
const parts: { page?: string; alert?: string } = {}

export function pageTitle(): string {
  return parts.page ?? original
}

export function setTitle(part: keyof typeof parts, text: string): () => void {
  parts[part] = text
  document.title = parts.alert ?? parts.page ?? original
  return () => {
    if (parts[part] !== text) return
    delete parts[part]
    document.title = parts.alert ?? parts.page ?? original
  }
}
