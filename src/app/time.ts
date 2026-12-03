import { useEffect, useState } from 'react'

const MINUTE = 60_000

export function formatExactTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
}

export function formatRelativeTime(
  value: string,
  now: number = Date.now(),
): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }
  const deltaSeconds = Math.round((date.getTime() - now) / 1000)
  const absolute = Math.abs(deltaSeconds)
  const formatter = new Intl.RelativeTimeFormat(undefined, {
    numeric: 'auto',
  })
  if (absolute < 60) {
    return 'just now'
  }
  if (absolute < 3600) {
    return formatter.format(Math.round(deltaSeconds / 60), 'minute')
  }
  if (absolute < 86_400) {
    return formatter.format(Math.round(deltaSeconds / 3600), 'hour')
  }
  if (absolute < 604_800) {
    return formatter.format(Math.round(deltaSeconds / 86_400), 'day')
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: 'numeric' }),
  })
}

/** Re-renders relative times without asking every caller to own a timer. */
export function useNow(intervalMs: number = MINUTE): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setNow(Date.now())
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])
  return now
}
