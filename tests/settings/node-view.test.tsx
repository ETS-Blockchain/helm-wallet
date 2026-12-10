import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AppContextHarness } from '../../src/app/appContext'
import { NodeView } from '../../src/features/settings/NodeView'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import { makeAppContext } from '../app/appFixture'

const INFO: NodeInfo = {
  status: 'ok',
  syncing: false,
  tip_hash: 'aa'.repeat(32),
  tip_height: 4n,
  available_supply: 1_000n,
  public_key: 'bb'.repeat(32),
  peers: ['peer-a'],
  cummulative_difficulty: 'cc'.repeat(32),
}

function renderNode(overrides: Parameters<typeof makeAppContext>[0] = {}) {
  const { app } = makeAppContext(overrides)
  return render(
    <AppContextHarness value={app}>
      <NodeView />
    </AppContextHarness>,
  )
}

afterEach(() => {
  cleanup()
})

describe('node view health', () => {
  it('shows the manual reindex path when quarantined', () => {
    renderNode({
      nodeConnection: 'quarantined',
      nodeInfo: { ...INFO, status: 'quarantined', tip_height: 0n },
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
      nodeInfo: { ...INFO, syncing: true },
    })

    expect(screen.getByText(/ok · syncing/i)).toBeInTheDocument()
    expect(screen.queryByText('Manual reindex required')).toBeNull()
  })
})
