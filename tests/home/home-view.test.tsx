import 'fake-indexeddb/auto'

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import type { AppContextValue, WalletServices } from '../../src/app/appContext'
import { HomeView } from '../../src/features/home/HomeView'
import { HelmClient } from '../../src/lib/helm/client'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import type { AccountRecord } from '../../src/lib/storage/db'
import {
  BACKUP_REMINDER_KEY,
  type ActivityRecord,
  type CachedBalance,
} from '../../src/lib/storage/db'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import type { VaultService } from '../../src/lib/vault/service'
import { makeAppContext } from '../app/appFixture'
import { makeVaultMock, type VaultMock } from '../vault/component-fixtures'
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

const INFO: NodeInfo = {
  tip_hash: 'cc'.repeat(32),
  tip_height: 99n,
  available_supply: 1_000n,
  public_key: 'dd'.repeat(32),
  peers: ['peer'],
  cummulative_difficulty: 'ee'.repeat(32),
}

const FETCHED_AT = '2026-12-03T12:30:00.000Z'
const REVISION = 'aa'.repeat(32)

const storages: TestStorage[] = []

async function storage(): Promise<TestStorage> {
  const opened = await openTestStorage('helm-home-view')
  storages.push(opened)
  return opened
}

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  for (const opened of storages.splice(0)) {
    await opened.close()
  }
})

function homeServices(
  opened: TestStorage,
  vault: VaultMock = makeVaultMock(),
): WalletServices {
  return {
    db: opened.db,
    repos: opened.repos,
    vault: vault as unknown as VaultService,
    sync: createInMemoryVaultSync(),
  }
}

function homeApp(
  services: WalletServices,
  overrides: Partial<AppContextValue> = {},
): AppContextValue {
  return makeAppContext({
    services,
    vaultStatus: { exists: true, locked: false, accountCount: 1 },
    accounts: [ACCOUNT],
    selectedAccountId: ACCOUNT.id,
    selectedAccount: ACCOUNT,
    profiles: [NODE_PROFILE],
    selectedProfileId: NODE_PROFILE.id,
    selectedProfile: NODE_PROFILE,
    nodeConnection: 'ready',
    nodeInfo: INFO,
    ...overrides,
  }).app
}

function renderHome(app: AppContextValue) {
  return render(
    <AppContext.Provider value={app}>
      <HomeView />
    </AppContext.Provider>,
  )
}

function freshCache(
  overrides: Partial<CachedBalance> = {},
): CachedBalance {
  return {
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    amount: '150',
    utxos: [],
    fetchedAt: FETCHED_AT,
    stale: false,
    epoch: 0,
    ...overrides,
  }
}

function activity(overrides: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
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
    ...overrides,
  }
}

async function expectFreshness(label: string) {
  await waitFor(() => {
    expect(screen.getByTestId('home-balance-freshness')).toHaveTextContent(label)
  })
}

describe('home view', () => {
  it('leads with the account selector and changes accounts through the app action', async () => {
    const user = userEvent.setup()
    const opened = await storage()
    const app = homeApp(homeServices(opened), {
      accounts: [ACCOUNT, SECOND_ACCOUNT],
    })
    renderHome(app)

    await user.selectOptions(screen.getByLabelText('Account'), SECOND_ACCOUNT.id)

    expect(app.selectAccount).toHaveBeenCalledWith(SECOND_ACCOUNT.id)
  })

  it('shows a loading state while the first balance read is pending', async () => {
    const opened = await storage()
    vi.spyOn(opened.repos.cache, 'get').mockReturnValue(
      new Promise<never>(() => undefined),
    )
    renderHome(homeApp(homeServices(opened)))

    await expectFreshness('Loading')
  })

  it('shows unknown rather than zero when no successful balance read exists', async () => {
    const opened = await storage()
    renderHome(homeApp(homeServices(opened)))

    await expectFreshness('Unknown')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('Unknown')
    expect(screen.getByTestId('home-balance-amount')).not.toHaveTextContent('0')
  })

  it('shows a fresh node-reported balance with its last successful refresh', async () => {
    const opened = await storage()
    await opened.repos.cache.put(freshCache({ amount: '1234' }))
    renderHome(homeApp(homeServices(opened)))

    await expectFreshness('Fresh')
    expect(screen.getByText('Node-reported balance')).toBeInTheDocument()
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('1,234')
    expect(screen.getByTestId('home-balance-refreshed-time')).toHaveAttribute(
      'datetime',
      FETCHED_AT,
    )
    expect(screen.queryByText('Available supply')).not.toBeInTheDocument()
  })

  it('shows a real empty balance as fresh zero, not unknown', async () => {
    const opened = await storage()
    await opened.repos.cache.put(freshCache({ amount: '0' }))
    renderHome(homeApp(homeServices(opened)))

    await expectFreshness('Fresh')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('0')
    expect(screen.getByTestId('home-balance-amount')).not.toHaveTextContent(
      'Unknown',
    )
  })

  it('shows the last amount and timestamp as stale after invalidation', async () => {
    const opened = await storage()
    await opened.repos.cache.put(freshCache())
    await opened.repos.reconciliation.bump(
      ACCOUNT.id,
      NODE_PROFILE.id,
      'submission',
      () => Date.parse(FETCHED_AT),
    )
    renderHome(homeApp(homeServices(opened)))

    await expectFreshness('Stale')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('150')
    expect(screen.getByTestId('home-balance-refreshed-time')).toHaveAttribute(
      'datetime',
      FETCHED_AT,
    )
    expect(screen.getAllByText(/last successful/i).length).toBeGreaterThan(0)
  })

  it('shows a storage error distinctly from an unknown balance', async () => {
    const opened = await storage()
    vi.spyOn(opened.repos.cache, 'get').mockRejectedValue(
      new Error('IndexedDB read failed'),
    )
    renderHome(homeApp(homeServices(opened)))

    expect(await screen.findByText(/IndexedDB read failed/)).toBeInTheDocument()
    await expectFreshness('Unknown')
  })

  it('shows submitted payments as a pending caveat and makes the balance stale', async () => {
    const opened = await storage()
    await opened.repos.cache.put(freshCache())
    const services = homeServices(opened)
    const view = renderHome(homeApp(services))
    await expectFreshness('Fresh')

    await opened.repos.activity.putWithBalanceInvalidation(
      activity({ status: 'submitted' }),
      { reason: 'submission', now: () => Date.parse(FETCHED_AT) },
    )
    view.rerender(
      <AppContext.Provider value={homeApp(services, { balanceVersion: 1 })}>
        <HomeView />
      </AppContext.Provider>,
    )

    await expectFreshness('Stale')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('150')
    expect(
      await screen.findByText(/Submitted, awaiting confirmation/i),
    ).toBeInTheDocument()
  })

  it('keeps an unknown outcome unknown with its caveat after reload', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      activity({ status: 'submission_unknown', amount: '75' }),
    )
    const services = homeServices(opened)
    const first = renderHome(homeApp(services))

    await expectFreshness('Unknown')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('Unknown')
    expect(
      await screen.findByText(/Outcome unknown — may have been accepted/i),
    ).toBeInTheDocument()

    first.unmount()
    renderHome(homeApp(services))

    await expectFreshness('Unknown')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('Unknown')
    expect(
      await screen.findByText(/Outcome unknown — may have been accepted/i),
    ).toBeInTheDocument()
  })

  it('invalidates on a confirmation change and refreshes to a new fresh balance', async () => {
    const user = userEvent.setup()
    const opened = await storage()
    await opened.repos.cache.put(freshCache())
    const submitted = activity({ status: 'submitted' })
    await opened.repos.activity.put(submitted)
    const services = homeServices(opened)
    const view = renderHome(homeApp(services))
    await expectFreshness('Fresh')

    const confirmed = {
      ...submitted,
      status: 'confirmed' as const,
      confirmations: '1',
      updatedAt: '2026-12-03T13:00:00.000Z',
    }
    await opened.repos.activity.compareAndPutWithBalanceInvalidation(
      submitted,
      confirmed,
      { reason: 'confirmation', now: () => Date.parse(FETCHED_AT) },
    )
    view.rerender(
      <AppContext.Provider value={homeApp(services, { balanceVersion: 2 })}>
        <HomeView />
      </AppContext.Provider>,
    )

    await expectFreshness('Stale')
    await waitFor(() => {
      expect(
        screen.queryByText(/Submitted, awaiting confirmation/i),
      ).not.toBeInTheDocument()
    })

    vi.spyOn(HelmClient.prototype, 'getInfo').mockResolvedValue({} as never)
    vi.spyOn(HelmClient.prototype, 'searchOutputs').mockResolvedValue([])
    await user.click(screen.getByRole('button', { name: 'Refresh' }))

    await expectFreshness('Fresh')
    expect(screen.getByTestId('home-balance-amount')).toHaveTextContent('0')
  })

  it('picks up another tab submission through the balance version', async () => {
    const opened = await storage()
    await opened.repos.cache.put(freshCache())
    const services = homeServices(opened)
    const view = renderHome(homeApp(services))
    await expectFreshness('Fresh')

    await opened.repos.activity.createWithBalanceInvalidation(
      activity({ id: 'other-tab', status: 'submitting' }),
      { reason: 'submission', now: () => Date.parse(FETCHED_AT) },
    )
    view.rerender(
      <AppContext.Provider value={homeApp(services, { balanceVersion: 1 })}>
        <HomeView />
      </AppContext.Provider>,
    )

    await expectFreshness('Stale')
    expect(
      await screen.findByText(/^Submitting$/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/Pending payments/i)).toBeInTheDocument()
  })

  it('shows the backup reminder only while the vault revision is unacknowledged', async () => {
    const opened = await storage()
    const vault = makeVaultMock({
      currentBackupRevision: vi.fn(async () => REVISION),
    })
    const services = homeServices(opened, vault)
    const first = renderHome(homeApp(services))

    expect(
      await screen.findByText(/Backup reminder: this vault has not been saved/i),
    ).toBeInTheDocument()

    await opened.repos.settings.put(BACKUP_REMINDER_KEY, {
      version: 1,
      vaultRevision: REVISION,
      acknowledgedAt: '2026-12-03T12:00:00.000Z',
    })
    first.unmount()
    vault.currentBackupRevision.mockClear()
    renderHome(homeApp(services))

    await waitFor(() => {
      expect(vault.currentBackupRevision).toHaveBeenCalledTimes(1)
    })
    expect(
      screen.queryByText(/Backup reminder: this vault has not been saved/i),
    ).not.toBeInTheDocument()
  })

  it('distinguishes no-node and offline-hint states from node compatibility', async () => {
    const opened = await storage()
    const first = renderHome(
      homeApp(homeServices(opened), {
        selectedProfile: null,
        selectedProfileId: null,
        profiles: [],
      }),
    )

    await expectFreshness('No node')
    expect(screen.getByText(/No node profile is selected/i)).toBeInTheDocument()
    first.unmount()

    renderHome(homeApp(homeServices(opened), { online: false }))
    expect(
      screen.getByText(/browser reports no network connection/i),
    ).toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
    expect(screen.getAllByText(/testnet/i).length).toBeGreaterThan(0)
  })

  it('opens and closes technical details with the keyboard', async () => {
    const user = userEvent.setup()
    const opened = await storage()
    renderHome(homeApp(homeServices(opened)))

    const trigger = screen.getByRole('button', { name: /technical details/i })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(NODE_PROFILE.baseUrl)).not.toBeVisible()

    trigger.focus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(NODE_PROFILE.baseUrl)).toBeVisible()
    expect(screen.getByText(INFO.tip_hash)).toBeVisible()

    trigger.focus()
    await user.keyboard(' ')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(NODE_PROFILE.baseUrl)).not.toBeVisible()
  })

  it('runs the node check from the technical details disclosure', async () => {
    const user = userEvent.setup()
    const opened = await storage()
    const app = homeApp(homeServices(opened))
    renderHome(app)

    await user.click(screen.getByRole('button', { name: /technical details/i }))
    await user.click(screen.getByRole('button', { name: 'Check connection' }))

    expect(app.checkConnection).toHaveBeenCalledTimes(1)
  })
})
