import { createContext, useContext, useEffect } from 'react'

import type { ViewId } from './router'

/** What the header refresh control does for one mounted view. */
export interface ViewRefresh {
  /** Accessible name for the header control, e.g. "Refresh balance". */
  label: string
  /** Refreshes the data the mounted view shows. */
  run: () => Promise<void>
  /** True while a refresh is in flight. */
  busy: boolean
}

export interface RegisteredRefresh extends ViewRefresh {
  id: ViewId
}

export interface RefreshRegistry {
  entry: RegisteredRefresh | null
  register: (id: ViewId, refresh: ViewRefresh) => void
  unregister: (id: ViewId) => void
}

export const RefreshContext = createContext<RefreshRegistry | null>(null)

/** The refresh published by the mounted view, or null when it has none. */
export function useViewRefreshEntry(): RegisteredRefresh | null {
  return useContext(RefreshContext)?.entry ?? null
}

/**
 * Publishes a view's refresh action to the header control. Passing null
 * withdraws the control, which is how a view with nothing to refresh hides it.
 * A view rendered without a RefreshProvider above it publishes nothing, so
 * component tests and isolated renders need no extra wiring.
 */
export function useViewRefresh(id: ViewId, refresh: ViewRefresh | null): void {
  const registry = useContext(RefreshContext)
  const register = registry?.register ?? null
  const unregister = registry?.unregister ?? null
  const busy = refresh?.busy ?? false
  const label = refresh?.label ?? null
  const run = refresh?.run ?? null

  useEffect(() => {
    if (register === null || unregister === null) {
      return
    }
    if (run === null || label === null) {
      unregister(id)
      return
    }
    register(id, { busy, label, run })
  }, [busy, id, label, register, run, unregister])

  useEffect(() => {
    if (unregister === null) {
      return
    }
    return () => unregister(id)
  }, [id, unregister])
}
