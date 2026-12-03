import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import type { AppContextValue } from '../../src/app/appContext'
import { ActivityView } from '../../src/features/activity/ActivityView'
import type {
  ActivityRecord,
  ActivityRepository,
  WalletRepositories,
} from '../../src/lib/storage/db'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import type { VaultService } from '../../src/lib/vault/service'
import { makeAppContext } from '../app/appFixture'
import { NODE_PROFILE } from '../workflows/fixtures'

function activityRecord(
  overrides: Partial<ActivityRecord> = {},
): ActivityRecord {
  return {
    id: 'activity-1',
    planFingerprint: 'aa'.repeat(32),
    transactionHash: 'bb'.repeat(32),
    accountId: 'account-1',
    nodeProfileId: NODE_PROFILE.id,
    recipient: 'cc'.repeat(32),
    amount: '400',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  }
}

function makeActivityApp(
  records: ActivityRecord[],
  overrides: Partial<AppContextValue> = {},
): AppContextValue {
  const activity = {
    list: vi.fn(async () => records),
  } as unknown as ActivityRepository
  const { app } = makeAppContext({
    services: {
      db: {} as IDBDatabase,
      repos: { activity } as unknown as WalletRepositories,
      vault: {} as unknown as VaultService,
      sync: createInMemoryVaultSync(),
    },
    profiles: [NODE_PROFILE],
    selectedProfileId: NODE_PROFILE.id,
    selectedProfile: NODE_PROFILE,
    activityVersion: 1,
    ...overrides,
  })
  return app
}

function renderActivity(app: AppContextValue) {
  return render(
    <AppContext.Provider value={app}>
      <ActivityView />
    </AppContext.Provider>,
  )
}

afterEach(() => {
  cleanup()
})

describe('activity view', () => {
  it('names the view Sent payments and shows an outgoing-only empty state', async () => {
    renderActivity(makeActivityApp([]))
    expect(
      await screen.findByRole('heading', { name: 'Sent payments' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/No payments have been submitted/i),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/outgoing-only/i).length).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/not complete transaction history/i).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/other browser profiles/i).length,
    ).toBeGreaterThan(0)
  })

  it('leads with amount, recipient, friendly date, and precise status', async () => {
    const record = activityRecord({
      id: 'a-primary',
      amount: '1234',
      recipient: 'dd'.repeat(32),
      createdAt: '2026-12-01T10:00:00.000Z',
    })
    renderActivity(makeActivityApp([record]))

    expect(await screen.findByText('1,234 units')).toBeInTheDocument()
    expect(screen.getByText(record.recipient)).toBeInTheDocument()
    expect(screen.getByText('Dec 1, 2026')).toBeInTheDocument()
    expect(screen.getByText('Submitted')).toBeInTheDocument()
    expect(
      screen.getByText(/Accepted by the node, not confirmed/i),
    ).toBeInTheDocument()
  })

  it('keeps hash, node/profile, and the exact ISO timestamp in expandable details', async () => {
    const record = activityRecord({
      id: 'a-details',
      transactionHash: 'ee'.repeat(32),
    })
    renderActivity(makeActivityApp([record]))

    const summary = await screen.findByText('Transaction details')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    expect(within(details as HTMLElement).getByText(record.transactionHash)).toBeInTheDocument()
    expect(
      within(details as HTMLElement).getByText(/Local node · testnet/),
    ).toBeInTheDocument()
    const exactTime = within(details as HTMLElement).getByText(
      '2026-12-01T10:00:00.000Z',
    )
    expect(exactTime.tagName).toBe('TIME')
    expect(exactTime).toHaveAttribute('dateTime', record.createdAt)
  })

  it('renders statuses, full confirmation counts, and local metadata', async () => {
    const records = [
      activityRecord({
        id: 'a-submitted',
        amount: '111',
        status: 'submitted',
        confirmations: '0',
      }),
      activityRecord({
        id: 'a-confirmed',
        amount: '222',
        status: 'confirmed',
        confirmations: '18446744073709551615',
        createdAt: '2026-12-01T11:00:00.000Z',
      }),
      activityRecord({
        id: 'a-unknown',
        amount: '333',
        status: 'submission_unknown',
        confirmations: '0',
      }),
      activityRecord({
        id: 'a-rejected',
        amount: '444',
        status: 'rejected',
      }),
      activityRecord({
        id: 'a-submitting',
        amount: '555',
        status: 'submitting',
      }),
    ]
    renderActivity(makeActivityApp(records))

    expect(await screen.findByText('111 units')).toBeInTheDocument()
    expect(screen.getByText('222 units')).toBeInTheDocument()
    expect(screen.getByText('Submitting')).toBeInTheDocument()
    expect(screen.getByText('Outcome unknown')).toBeInTheDocument()
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(
      screen.getByText('18446744073709551615 reported confirmations'),
    ).toBeInTheDocument()
    expect(screen.getAllByText('No confirmations reported').length).toBeGreaterThan(
      0,
    )
    expect(screen.getAllByText(/Local node · testnet/).length).toBeGreaterThan(0)
    expect(
      screen.getByText(/never rebroadcasts it automatically/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/duplicate payment/i)).toBeInTheDocument()
    expect(
      screen.getByText(/node definitively rejected this transaction/i),
    ).toBeInTheDocument()
  })

  it('shows chain-reorganization and offline warnings', async () => {
    const records = [
      activityRecord({
        id: 'a-reorg',
        status: 'confirmed',
        confirmations: '2',
      }),
    ]
    renderActivity(
      makeActivityApp(records, {
        online: false,
        reorgWarningIds: ['a-reorg'],
      }),
    )

    expect(
      await screen.findByText(/Confirmation polling is paused/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/reported confirmation count decreased/i),
    ).toBeInTheDocument()
  })

  it('explains recovered interrupted submissions', async () => {
    renderActivity(
      makeActivityApp([], {
        recoveredActivityCount: 2,
      }),
    )
    expect(
      await screen.findByText(/2 interrupted submissions were/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/was not rebroadcast/i)).toBeInTheDocument()
  })

  it('reloads when the activity revision changes', async () => {
    const first = [activityRecord({ id: 'a-1', amount: '100' })]
    const second = [
      activityRecord({ id: 'a-1', amount: '100' }),
      activityRecord({ id: 'a-2', amount: '200', transactionHash: 'dd'.repeat(32) }),
    ]
    const list = vi.fn(async () => first)
    const activity = {
      list,
    } as unknown as ActivityRepository
    const base = makeAppContext({
      services: {
        db: {} as IDBDatabase,
        repos: { activity } as unknown as WalletRepositories,
        vault: {} as unknown as VaultService,
        sync: createInMemoryVaultSync(),
      },
      profiles: [NODE_PROFILE],
      activityVersion: 1,
    }).app
    const view = renderActivity(base)
    expect(await screen.findByText('100 units')).toBeInTheDocument()

    list.mockImplementation(async () => second)
    view.rerender(
      <AppContext.Provider value={{ ...base, activityVersion: 2 }}>
        <ActivityView />
      </AppContext.Provider>,
    )
    expect(await screen.findByText('200 units')).toBeInTheDocument()
  })

  it('shows a local read failure without crashing', async () => {
    const activity = {
      list: vi.fn(async () => {
        throw new Error('quota')
      }),
    } as unknown as ActivityRepository
    const app = makeAppContext({
      services: {
        db: {} as IDBDatabase,
        repos: { activity } as unknown as WalletRepositories,
        vault: {} as unknown as VaultService,
        sync: createInMemoryVaultSync(),
      },
    }).app
    renderActivity(app)
    expect(
      await screen.findByText(/Local sent payments could not be read/i),
    ).toBeInTheDocument()
  })
})
