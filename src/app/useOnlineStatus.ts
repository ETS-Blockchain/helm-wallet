import { useEffect, useState } from 'react'

export function readOnlineStatus(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() => readOnlineStatus())

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return online
}
