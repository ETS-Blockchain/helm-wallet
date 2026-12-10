import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'

import { RefreshContext } from './refresh'
import type { RefreshRegistry, RegisteredRefresh, ViewRefresh } from './refresh'
import type { ViewId } from './router'

/**
 * Holds the refresh action published by the mounted view so the header can
 * run it. Registration is idempotent: a view that re-publishes the same action
 * on every render cannot drive a render loop of its own.
 */
export function RefreshProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<RegisteredRefresh | null>(null)

  const register = useCallback((id: ViewId, refresh: ViewRefresh) => {
    setEntry((current) =>
      current !== null &&
      current.id === id &&
      current.label === refresh.label &&
      current.busy === refresh.busy &&
      current.run === refresh.run
        ? current
        : { id, ...refresh },
    )
  }, [])

  const unregister = useCallback((id: ViewId) => {
    setEntry((current) => (current?.id === id ? null : current))
  }, [])

  const value: RefreshRegistry = { entry, register, unregister }

  return (
    <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>
  )
}
