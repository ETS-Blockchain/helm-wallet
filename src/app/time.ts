import { useEffect, useState } from 'react'

export function formatExactTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
}

/** Built once: constructing this per call dominated relative-time rendering. */
let relativeFormatter: Intl.RelativeTimeFormat | null = null

function getRelativeFormatter(): Intl.RelativeTimeFormat {
  if (relativeFormatter === null) {
    relativeFormatter = new Intl.RelativeTimeFormat(undefined, {
      numeric: 'auto',
    })
  }
  return relativeFormatter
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
  const formatter = getRelativeFormatter()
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

/**
 * One process-wide clock shared by every relative time on screen. Each row
 * owning its own interval meant N timers for N rows; one tick now notifies all
 * subscribers, and the timer stops when nothing is mounted. While mounted it
 * keeps ticking, matching the previous per-row behaviour, and a visibility
 * change republishes immediately so times are not stale on return.
 */
const RELATIVE_CLOCK_MS = 30_000
const clockListeners = new Set<(now: number) => void>()
let clockTimer: ReturnType<typeof setInterval> | null = null
let clockNow = Date.now()

function publishClock(): void {
  clockNow = Date.now()
  for (const listener of clockListeners) {
    listener(clockNow)
  }
}

function handleClockVisibility(): void {
  if (document.visibilityState === 'visible') {
    publishClock()
  }
}

function startClock(): void {
  // Refresh the shared value first: a component mounting after the last
  // subscriber left would otherwise render a `now` minutes old.
  publishClock()
  if (clockTimer !== null) {
    return
  }
  clockTimer = setInterval(publishClock, RELATIVE_CLOCK_MS)
  document.addEventListener('visibilitychange', handleClockVisibility)
}

function stopClock(): void {
  if (clockTimer === null) {
    return
  }
  clearInterval(clockTimer)
  clockTimer = null
  document.removeEventListener('visibilitychange', handleClockVisibility)
}

/** Subscribes to the shared clock; the timer only runs while something listens. */
export function useSharedNow(): number {
  const [now, setNow] = useState(clockNow)
  useEffect(() => {
    const listener = (next: number) => setNow(next)
    clockListeners.add(listener)
    startClock()
    return () => {
      clockListeners.delete(listener)
      if (clockListeners.size === 0) {
        stopClock()
      }
    }
  }, [])
  return now
}

/**
 * Kept for existing call sites. Every caller uses the shared 30 s rate, so this
 * delegates unconditionally rather than branching on a hook.
 */
export function useNow(intervalMs?: number): number {
  void intervalMs
  return useSharedNow()
}

