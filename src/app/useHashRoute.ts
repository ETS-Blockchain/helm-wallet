import { useCallback, useEffect, useState } from 'react'

import { parseViewHash, viewPath } from './router'
import type { ViewId } from './router'

export interface HashRoute {
  view: ViewId
  navigate: (view: ViewId) => void
}

function currentHash(): string {
  return typeof window === 'undefined' ? '' : window.location.hash
}

export function useHashRoute(): HashRoute {
  const [view, setView] = useState<ViewId>(() => parseViewHash(currentHash()))

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const update = () => setView(parseViewHash(currentHash()))
    window.addEventListener('hashchange', update)
    update()
    return () => window.removeEventListener('hashchange', update)
  }, [])

  const navigate = useCallback((next: ViewId) => {
    if (typeof window === 'undefined') {
      setView(next)
      return
    }
    const path = viewPath(next)
    if (window.location.hash === path) {
      setView(next)
      return
    }
    window.location.hash = path
  }, [])

  return { view, navigate }
}
