import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { NodeView } from '../../src/features/settings/NodeView'
import { makeAppContext } from '../app/appFixture'

function renderNode(overrides: Parameters<typeof makeAppContext>[0] = {}) {
  const { app } = makeAppContext(overrides)
  return render(
    <AppContext.Provider value={app}>
      <NodeView />
    </AppContext.Provider>,
  )
}

afterEach(() => {
  cleanup()
})

describe('node view health', () => {
  it('shows the manual reindex path when quarantined', () => {
    renderNode({
      nodeConnection: 'quarantined',
      nodeHealth: {
        status: 'reindex_required',
        syncing: false,
        needs_reindex: true,
        tip_height: 0,
        tip_hash: null,
      },
    })

    expect(screen.getByText('Manual reindex required')).toBeInTheDocument()
    expect(screen.getByText(/delete only/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reindex guide' })).toHaveAttribute(
      'href',
      expect.stringContaining('troubleshooting'),
    )
  })

  it('shows syncing as informational detail', () => {
    renderNode({
      nodeConnection: 'ready',
      nodeSyncing: true,
      nodeHealth: {
        status: 'ok',
        syncing: true,
        needs_reindex: false,
        tip_height: 4,
        tip_hash: null,
      },
    })

    expect(screen.getByText(/ok · syncing/i)).toBeInTheDocument()
    expect(screen.queryByText('Manual reindex required')).toBeNull()
  })
})
