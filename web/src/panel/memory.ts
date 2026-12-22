import { create } from 'zustand'

interface Place {
  scroll: number
  row: string
}

const places = new Map<string, Place>()

export function rememberPlace(key: string, place: Place) {
  places.set(key, place)
}

export function recallPlace(key: string): Place | undefined {
  return places.get(key)
}

export function forgetPlace(key: string) {
  places.delete(key)
}

const useOpened = create<Record<string, boolean>>(() => ({}))

export function useOpen(name: string): [boolean, (open: boolean) => void] {
  const open = useOpened((s) => s[name] ?? false)
  return [open, (next) => useOpened.setState({ [name]: next })]
}
