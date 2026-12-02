import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { HomeView } from '../../src/features/home/HomeView'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import { makeAppContext } from '../app/appFixture'

const ACCOUNT = {
  id: 'account-1',
  name: 'Primary',
  publicKeyHex: 'aa'.repeat(32),
  address: 'bb'.repeat(32),
  createdAt: '2026-01-01T00:00:00.000Z',
}
const PROFILE = {
  id: 'dedicated',
  name: 'Dedicated Node',
  baseUrl: 'http://helm-node:3333',
  networkLabel: 'helm-testnet',
  dedicated: true,
}
const INFO: NodeInfo = {
  tip_hash: 'cc'.repeat(32),
  tip_height: 99n,
  available_supply: 1_000n,
  public_key: 'dd'.repeat(32),
  peers: ['peer'],
  cummulative_difficulty: 'ee'.repeat(32),
}

afterEach(() => {
  cleanup()
})

describe('home view', () => {
  it('summarizes the vault, selected account, node profile, and tip', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext({
      vaultStatus: { exists: true, locked: false, accountCount: 1 },
      accounts: [ACCOUNT],
      selectedAccountId: ACCOUNT.id,
      selectedAccount: ACCOUNT,
      profiles: [PROFILE],
      selectedProfileId: PROFILE.id,
      selectedProfile: PROFILE,
      nodeConnection: 'ready',
      nodeInfo: INFO,
      runtimeConfig: {
        dedicatedNode: {
          name: PROFILE.name,
          baseUrl: PROFILE.baseUrl,
          networkLabel: PROFILE.networkLabel,
        },
      },
    })
    render(
      <AppContext.Provider value={app}>
        <HomeView />
      </AppContext.Provider>,
    )

    expect(screen.getByText('Primary')).toBeInTheDocument()
    expect(screen.getByText(ACCOUNT.address)).toBeInTheDocument()
    expect(screen.getByText('Dedicated Node')).toBeInTheDocument()
    expect(screen.getByText('helm-testnet (user-assigned)')).toBeInTheDocument()
    expect(screen.getByText('99')).toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Check connection' }))
    expect(app.checkConnection).toHaveBeenCalledTimes(1)
  })

  it('shows an offline warning and prompts for a missing profile', () => {
    const { app } = makeAppContext({
      vaultStatus: { exists: true, locked: false, accountCount: 0 },
      online: false,
      selectedProfile: null,
      selectedProfileId: null,
      profiles: [],
    })
    render(
      <AppContext.Provider value={app}>
        <HomeView />
      </AppContext.Provider>,
    )

    expect(screen.getByText(/This browser is offline/)).toBeInTheDocument()
    expect(screen.getByText(/No node profile is selected/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Check connection' }),
    ).toBeDisabled()
  })
})
