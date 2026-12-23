import { useEffect, useState } from 'react'

export function useNow(intervalMs = 5000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    const timer = setInterval(read, intervalMs)
    document.addEventListener('visibilitychange', read)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [intervalMs])
  return now
}
