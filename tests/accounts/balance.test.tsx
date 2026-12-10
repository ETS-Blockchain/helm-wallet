import 'fake-indexeddb/auto'

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import type { AppContextValue } from '../../src/app/appContext'
import { useAccountBalance } from '../../src/features/accounts/useAccountBalance'
import { HelmClient } from '../../src/lib/helm/client'
import type { AccountRecord } from '../../src/lib/storage/db'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import type { VaultService } from '../../src/lib/vault/service'
import { makeAppContext } from '../app/appFixture'
import {
  ACCOUNT,
  NODE_PROFILE,
  openTestStorage,
  type TestStorage,
} from '../workflows/fixtures'

const SECOND_ACCOUNT: AccountRecord = {
  ...ACCOUNT,
  id: 'account-2',
  name: 'Secondary',
  publicKeyHex: 'dd'.repeat(32),
  address: 'ee'.repeat(32),
  createdAt: '2026-12-03T12:00:00.000Z',
}

const storages: TestStorage[] = []

async function storage(): Promise<TestStorage> {
  const opened = await openTestStorage('helm-balance-hook')
  storages.push(opened)
  return opened
}

afterEach(async () => {
  cleanup()
  for (const opened of storages.splice(0)) {
    await opened.close()
  }
})

function Probe({ account = ACCOUNT }: { account?: AccountRecord }) {
  const balance = useAccountBalance(account, NODE_PROFILE, 0)
  return (
    <div>
      <span data-testid="freshness">{balance.freshness}</span>
      <span data-testid="amount">{balance.amount ?? 'null'}</span>
      <span data-testid="spendable">{balance.spendableAmount ?? 'null'}</span>
      <span data-testid="components">
        {String(balance.componentsKnown)}
      </span>
      <span data-testid="pending">{balance.pending.length}</span>
      <span data-testid="can-prepare">{balance.canPrepare ? 'yes' : 'no'}</span>
      <span data-testid="refreshing">{balance.refreshing ? 'yes' : 'no'}</span>
      <button type="button" onClick={() => void balance.refresh()}>
        Refresh
      </button>
    </div>
  )
}

function renderProbe(
  opened: TestStorage,
  overrides: Partial<AppContextValue> = {},
  account: AccountRecord = ACCOUNT,
  sync = createInMemoryVaultSync(),
) {
  const { app } = makeAppContext({
    services: {
      db: opened.db,
      repos: opened.repos,
      vault: {} as unknown as VaultService,
      sync,
    },
    accounts: [ACCOUNT as AccountRecord, SECOND_ACCOUNT],
    selectedAccountId: account.id,
    selectedAccount: account,
    profiles: [NODE_PROFILE],
    selectedProfileId: NODE_PROFILE.id,
    selectedProfile: NODE_PROFILE,
    ...overrides,
  })
  return {
    sync,
    app,
    ...render(
      <AppContext.Provider value={app}>
        <Probe account={account} />
      </AppContext.Provider>,
    ),
  }
}

describe('useAccountBalance', () => {
  it('reports unknown instead of zero when no successful read exists', async () => {
    const opened = await storage()
    renderProbe(opened)

    await waitFor(() => {
      expect(screen.getByTestId('freshness')).toHaveTextContent('unknown')
    })
    expect(screen.getByTestId('amount')).toHaveTextContent('null')
  })

  it('reports fresh when cache epoch matches and stale otherwise', async () => {
    const opened = await storage()
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '150',
      spendableAmount: '150',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    const view = renderProbe(opened)

    await waitFor(() => {
      expect(screen.getByTestId('freshness')).toHaveTextContent('fresh')
    })
    expect(screen.getByTestId('amount')).toHaveTextContent('150')

    await opened.repos.reconciliation.bump(
      ACCOUNT.id,
      NODE_PROFILE.id,
      'submission',
      () => 0,
    )
    view.unmount()
    renderProbe(opened, { balanceVersion: 1 })

    await waitFor(() => {
      expect(screen.getByTestId('freshness')).toHaveTextContent('stale')
    })
    expect(screen.getByTestId('amount')).toHaveTextContent('150')
  })

  it('withholds Spendable when migrated components are unknown', async () => {
    const opened = await storage()
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '180',
      spendableAmount: '0',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: false,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: true,
      epoch: 0,
    })
    renderProbe(opened)

    await waitFor(() => {
      expect(screen.getByTestId('freshness')).toHaveTextContent('stale')
    })
    expect(screen.getByTestId('amount')).toHaveTextContent('180')
    expect(screen.getByTestId('spendable')).toHaveTextContent('null')
    expect(screen.getByTestId('components')).toHaveTextContent('false')
  })

  it('exposes unresolved payment caveats', async () => {
    const opened = await storage()
    await opened.repos.activity.put({
      id: 'activity-1',
      planFingerprint: 'aa'.repeat(32),
      transactionHash: 'bb'.repeat(32),
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      recipient: 'cc'.repeat(32),
      amount: '100',
      fee: '0',
      status: 'submitted',
      confirmations: '0',
      createdAt: '2026-12-03T12:00:00.000Z',
      updatedAt: '2026-12-03T12:00:00.000Z',
    })
    renderProbe(opened)

    await waitFor(() => {
      expect(screen.getByTestId('pending')).toHaveTextContent('1')
    })
  })

  it('reports unknown while reconciliation is not ready', async () => {
    const opened = await storage()
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '150',
      spendableAmount: '150',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderProbe(opened, { reconciliationReady: false })

    await waitFor(() => {
      expect(screen.getByTestId('freshness')).toHaveTextContent('unknown')
    })
    expect(screen.getByTestId('amount')).toHaveTextContent('null')
    expect(screen.getByTestId('can-prepare')).toHaveTextContent('no')
  })

  it('propagates a quarantined refresh to the app connection check', async () => {
    const opened = await storage()
    vi.spyOn(HelmClient.prototype, 'getInfo').mockResolvedValue({
      status: 'quarantined',
      syncing: false,
      tip_hash: '00'.repeat(32),
      tip_height: 1n,
      available_supply: 0n,
      public_key: '00'.repeat(32),
      peers: [],
      cummulative_difficulty: '00'.repeat(32),
    })
    const checkConnection = vi.fn(async () => undefined)
    renderProbe(opened, { checkConnection })

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

    await waitFor(() =>
      expect(checkConnection).toHaveBeenCalledWith(NODE_PROFILE),
    )
  })

  it('posts a cross-tab balance message after a refresh', async () => {
    const opened = await storage()
    vi.spyOn(HelmClient.prototype, 'getInfo').mockResolvedValue({
      status: 'ok',
      syncing: false,
      tip_hash: '00'.repeat(32),
      tip_height: 1n,
      available_supply: 0n,
      public_key: '00'.repeat(32),
      peers: [],
      cummulative_difficulty: '00'.repeat(32),
    })
    vi.spyOn(HelmClient.prototype, 'getAddressUtxos').mockResolvedValue({
      items: [],
      next_cursor: null,
    })
    const view = renderProbe(opened)
    const post = vi.spyOn(view.sync, 'post')

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'balance',
          accountId: ACCOUNT.id,
          nodeProfileId: NODE_PROFILE.id,
        }),
      )
    })
  })

  it('clears the refresh spinner when an effect read supersedes it', async () => {
    const opened = await storage()
    let resolveInfo: ((value: never) => void) | undefined
    const pendingInfo = new Promise<never>((resolve) => {
      resolveInfo = resolve
    })
    vi.spyOn(HelmClient.prototype, 'getInfo').mockReturnValue(pendingInfo)
    vi.spyOn(HelmClient.prototype, 'getAddressUtxos').mockResolvedValue({
      items: [],
      next_cursor: null,
    })
    const view = renderProbe(opened)

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => {
      expect(screen.getByTestId('refreshing')).toHaveTextContent('yes')
    })

    const { app: nextApp } = makeAppContext({
      services: {
        db: opened.db,
        repos: opened.repos,
        vault: {} as unknown as VaultService,
        sync: view.sync,
      },
      accounts: [ACCOUNT],
      selectedAccountId: ACCOUNT.id,
      selectedAccount: ACCOUNT,
      profiles: [NODE_PROFILE],
      selectedProfileId: NODE_PROFILE.id,
      selectedProfile: NODE_PROFILE,
      balanceVersion: 1,
    })
    view.rerender(
      <AppContext.Provider value={nextApp}>
        <Probe />
      </AppContext.Provider>,
    )
    await act(async () => {
      resolveInfo?.({} as never)
      await pendingInfo.catch(() => undefined)
    })

    await waitFor(() => {
      expect(screen.getByTestId('refreshing')).toHaveTextContent('no')
    })
  })

  it('keeps pending caveats across a remount', async () => {
    const opened = await storage()
    await opened.repos.activity.put({
      id: 'activity-1',
      planFingerprint: 'aa'.repeat(32),
      transactionHash: 'bb'.repeat(32),
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      recipient: 'cc'.repeat(32),
      amount: '100',
      fee: '0',
      status: 'submitted',
      confirmations: '0',
      createdAt: '2026-12-03T12:00:00.000Z',
      updatedAt: '2026-12-03T12:00:00.000Z',
    })
    const first = renderProbe(opened)
    await waitFor(() => {
      expect(screen.getByTestId('pending')).toHaveTextContent('1')
    })
    first.unmount()
    renderProbe(opened)
    await waitFor(() => {
      expect(screen.getByTestId('pending')).toHaveTextContent('1')
    })
  })

  it('never shows the previous account balance after an account switch', async () => {
    const opened = await storage()
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '150',
      spendableAmount: '150',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    await opened.repos.cache.put({
      accountId: SECOND_ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '200',
      spendableAmount: '200',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    const view = renderProbe(opened)
    await waitFor(() => {
      expect(screen.getByTestId('amount')).toHaveTextContent('150')
    })

    const { app: nextApp } = makeAppContext({
      services: {
        db: opened.db,
        repos: opened.repos,
        vault: {} as unknown as VaultService,
        sync: view.sync,
      },
      accounts: [ACCOUNT, SECOND_ACCOUNT],
      selectedAccountId: SECOND_ACCOUNT.id,
      selectedAccount: SECOND_ACCOUNT,
      profiles: [NODE_PROFILE],
      selectedProfileId: NODE_PROFILE.id,
      selectedProfile: NODE_PROFILE,
    })
    view.rerender(
      <AppContext.Provider value={nextApp}>
        <Probe account={SECOND_ACCOUNT} />
      </AppContext.Provider>,
    )

    expect(screen.getByTestId('amount')).toHaveTextContent('null')
    await waitFor(() => {
      expect(screen.getByTestId('amount')).toHaveTextContent('200')
    })
    expect(screen.queryByText('150')).not.toBeInTheDocument()
  })
})
