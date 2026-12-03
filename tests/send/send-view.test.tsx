import 'fake-indexeddb/auto'

import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import { AppContext } from '../../src/app/appContext'
import { SendView } from '../../src/features/send/SendView'
import { useSendDraft } from '../../src/features/send/useSendDraft'
import type { ActivityRecord } from '../../src/lib/storage/db'
import type { OutputEntry } from '../../src/lib/helm/types'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import type { VaultService } from '../../src/lib/vault/service'
import { makeAppContext } from '../app/appFixture'
import {
  ACCOUNT,
  NODE_PROFILE,
  makeUtxo,
  openTestStorage,
  type TestStorage,
} from '../workflows/fixtures'

const RECIPIENT = 'cc'.repeat(32)
const INFO = {
  tip_hash: 'aa'.repeat(32),
  tip_height: 10,
  available_supply: 1_000_000,
  public_key: 'bb'.repeat(32),
  peers: ['peer'],
  cummulative_difficulty: 'dd'.repeat(32),
}

function outputJson(entry: OutputEntry) {
  return {
    id: entry.id,
    output: {
      version: entry.output.version,
      amount: Number(entry.output.amount),
      data: entry.output.data,
      commitment: entry.output.commitment,
    },
  }
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function stubNode(outputs: OutputEntry[] = [makeUtxo(1_000n)]) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      void init
      const url = String(input)
      if (url === '/api/helm/outputs/search') {
        return jsonResponse(outputs.map(outputJson))
      }
      if (url === '/api/helm/info') {
        return jsonResponse(INFO)
      }
      return new Response('not found', { status: 404 })
    },
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function activityRecord(overrides: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id: 'activity-1',
    planFingerprint: 'aa'.repeat(32),
    transactionHash: 'ee'.repeat(32),
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    recipient: RECIPIENT,
    amount: '50',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  }
}

let storage: TestStorage

function makeSendApp(
  overrides: Partial<AppContextValue> = {},
): AppContextValue {
  const { app } = makeAppContext({
    services: {
      db: storage.db,
      repos: storage.repos,
      vault: {} as unknown as VaultService,
      sync: createInMemoryVaultSync(),
    },
    accounts: [ACCOUNT],
    selectedAccountId: ACCOUNT.id,
    selectedAccount: ACCOUNT,
    profiles: [NODE_PROFILE],
    selectedProfileId: NODE_PROFILE.id,
    selectedProfile: NODE_PROFILE,
    online: true,
    nodeConnection: 'idle',
    ...overrides,
  })
  return app
}

function renderSend(app: AppContextValue) {
  return render(
    <AppContext.Provider value={app}>
      <SendView />
    </AppContext.Provider>,
  )
}

function DraftHarness({ app }: { app: AppContextValue }) {
  const draft = useSendDraft(app)
  return (
    <div>
      <label>
        Harness recipient
        <input
          value={draft.recipient}
          onChange={(event) => draft.setRecipient(event.target.value)}
        />
      </label>
      <label>
        Harness amount
        <input
          value={draft.amount}
          onChange={(event) => draft.setAmount(event.target.value)}
        />
      </label>
      <button type="button" onClick={() => void draft.prepare()}>
        Harness review
      </button>
      <p data-testid="draft-state">
        {draft.prepared !== null
          ? 'prepared'
          : draft.reviewStale
            ? 'stale'
            : 'idle'}
      </p>
    </div>
  )
}

async function prepareReview(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (Helm units)'), '400')
  await user.click(screen.getByRole('button', { name: 'Review payment' }))
  await screen.findByRole('heading', { name: 'Review payment' })
}

beforeEach(async () => {
  storage = await openTestStorage('helm-send-view-test')
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await storage.close()
})

describe('send preparation view', () => {
  it('uses plain payment labels and actions', () => {
    renderSend(makeSendApp())

    expect(screen.getByLabelText('Recipient address')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount (Helm units)')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Review payment' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Amount (integer units)')).toBeNull()
  })

  it('puts source, balance, pending caveats, and node context before the fields', async () => {
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000',
      utxos: [makeUtxo(1_000n)],
      fetchedAt: '2026-12-02T09:30:00.000Z',
      stale: false,
      epoch: 0,
    })
    await storage.repos.activity.create(
      activityRecord({ status: 'submission_unknown', amount: '50' }),
    )

    renderSend(makeSendApp())

    const context = screen.getByTestId('send-source-context')
    const recipient = screen.getByLabelText('Recipient address')
    expect(
      context.compareDocumentPosition(recipient) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    await waitFor(() =>
      expect(within(context).getByText('1,000 units')).toBeInTheDocument(),
    )
    expect(within(context).getByText(ACCOUNT.name)).toBeInTheDocument()
    expect(within(context).getByText(ACCOUNT.address)).toBeInTheDocument()
    expect(
      within(context).getByText('Node-reported balance'),
    ).toBeInTheDocument()
    expect(within(context).getByText('Outcome unknown')).toBeInTheDocument()
    expect(within(context).getByText('50 units')).toBeInTheDocument()
    expect(within(context).getByText(NODE_PROFILE.name)).toBeInTheDocument()
    expect(
      within(context).getByText(/testnet \(user-assigned\)/),
    ).toBeInTheDocument()
  })

  it('never renders an unknown balance as zero', async () => {
    renderSend(makeSendApp())

    const balance = screen.getByTestId('send-balance')
    await waitFor(() =>
      expect(within(balance).getByText('Unknown')).toBeInTheDocument(),
    )
    expect(within(balance).queryByText(/0 units/)).toBeNull()
  })

  it('prepares a zero-fee review with source, recipient, amount, and fee', async () => {
    const user = userEvent.setup()
    const fetchMock = stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    renderSend(app)

    await prepareReview(user)

    expect(screen.getByText('400 units')).toBeInTheDocument()
    expect(screen.getByText('600 units')).toBeInTheDocument()
    expect(screen.getByText('0 units')).toBeInTheDocument()
    expect(screen.getByText('1 UTXO')).toBeInTheDocument()
    expect(screen.getByText('Local node')).toBeInTheDocument()
    expect(screen.getByText(/testnet \(user-assigned\)/)).toBeInTheDocument()
    expect(screen.getByText(ACCOUNT.name)).toBeInTheDocument()
    expect(screen.getByText(ACCOUNT.address)).toBeInTheDocument()
    expect(screen.getByText(RECIPIENT)).toBeInTheDocument()
    expect(screen.getByText(/irreversible/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Confirm and send' }),
    ).toBeInTheDocument()

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/helm/outputs/search')
    expect(init?.headers).toMatchObject({
      'X-Helm-Node-URL': NODE_PROFILE.baseUrl,
    })
  })

  it('discloses input diagnostics and node URL under Technical details', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000n)])
    renderSend(makeSendApp())

    await prepareReview(user)

    const summary = screen.getByText('Technical details')
    const details = summary.closest('details')
    expect(details).not.toBeNull()

    expect(within(details!).getByText('1 UTXO')).toBeInTheDocument()
    expect(within(details!).getByText('600 units')).toBeInTheDocument()
    expect(within(details!).getByText('Fingerprint')).toBeInTheDocument()
    expect(
      within(details!).getByText(NODE_PROFILE.baseUrl),
    ).toBeInTheDocument()
    expect(
      within(details!).getByText(/smallest set/i),
    ).toBeInTheDocument()

    expect(details).not.toHaveTextContent(RECIPIENT)
    expect(details).not.toHaveTextContent('400 units')
  })

  it('associates field errors and focuses the first invalid field', async () => {
    const user = userEvent.setup()
    const fetchMock = stubNode()
    renderSend(makeSendApp())

    const recipient = screen.getByLabelText('Recipient address')
    const amount = screen.getByLabelText('Amount (Helm units)')

    await user.type(recipient, 'not-hex')
    await user.type(amount, '400')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))

    await waitFor(() => expect(recipient).toHaveFocus())
    expect(recipient).toHaveAttribute('aria-invalid', 'true')
    expect(recipient.getAttribute('aria-describedby')).toContain(
      'send-recipient-error',
    )
    expect(
      document.getElementById('send-recipient-error'),
    ).toHaveTextContent(/64-character hexadecimal recipient/i)

    await user.clear(recipient)
    await user.type(recipient, RECIPIENT)
    await user.clear(amount)
    await user.type(amount, '1.5')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))

    await waitFor(() => expect(amount).toHaveFocus())
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    expect(amount.getAttribute('aria-describedby')).toContain(
      'send-amount-error',
    )
    expect(
      document.getElementById('send-amount-error'),
    ).toHaveTextContent(/positive integer amount/i)

    await user.clear(amount)
    await user.type(amount, '18446744073709551616')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    expect(
      await screen.findByText(/no greater than 18446744073709551615/i),
    ).toBeInTheDocument()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('disables preparation for a stale cache until refresh succeeds', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '0',
      utxos: [],
      fetchedAt: '2026-12-01T00:00:00.000Z',
      stale: true,
      epoch: 0,
    })
    const fetchMock = stubNode([makeUtxo(1_000n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (Helm units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    expect(
      await screen.findByText(/Refresh node data before preparing another payment/i),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Refresh node data' }))
    await screen.findByText('Node data refreshed.')
    expect(screen.getByText(/1,000 units/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Review payment' }))
    await screen.findByRole('heading', { name: 'Review payment' })
  })

  it('invalidates a stored review when the recipient or amount changes', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    render(
      <AppContext.Provider value={app}>
        <DraftHarness app={app} />
      </AppContext.Provider>,
    )

    const recipient = screen.getByLabelText('Harness recipient')
    const amount = screen.getByLabelText('Harness amount')
    await user.type(recipient, RECIPIENT)
    await user.type(amount, '400')
    await user.click(screen.getByRole('button', { name: 'Harness review' }))
    await waitFor(() =>
      expect(screen.getByTestId('draft-state')).toHaveTextContent('prepared'),
    )

    await user.clear(amount)
    await user.type(amount, '401')
    expect(screen.getByTestId('draft-state')).toHaveTextContent('stale')

    await user.click(screen.getByRole('button', { name: 'Harness review' }))
    await waitFor(() =>
      expect(screen.getByTestId('draft-state')).toHaveTextContent('prepared'),
    )

    await user.clear(recipient)
    await user.type(recipient, 'dd'.repeat(32))
    expect(screen.getByTestId('draft-state')).toHaveTextContent('stale')
  })

  it('invalidates a review when the selected account changes', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    const view = renderSend(app)

    await prepareReview(user)

    const otherAccount = {
      ...ACCOUNT,
      id: 'account-2',
      name: 'Secondary',
      address: 'dd'.repeat(32),
    }
    view.rerender(
      <AppContext.Provider
        value={{
          ...app,
          accounts: [ACCOUNT, otherAccount],
          selectedAccountId: otherAccount.id,
          selectedAccount: otherAccount,
        }}
      >
        <SendView />
      </AppContext.Provider>,
    )

    expect(screen.getByText(/payment inputs changed/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Review payment' }),
    ).not.toBeInTheDocument()
  })

  it('invalidates a review when the selected profile changes', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    const view = renderSend(app)

    await prepareReview(user)

    const otherProfile = {
      ...NODE_PROFILE,
      id: 'node-2',
      name: 'Other node',
      baseUrl: 'http://127.0.0.1:4444',
    }
    view.rerender(
      <AppContext.Provider
        value={{
          ...app,
          profiles: [otherProfile],
          selectedProfile: otherProfile,
          selectedProfileId: otherProfile.id,
          profileVersion: 1,
        }}
      >
        <SendView />
      </AppContext.Provider>,
    )

    expect(
      screen.getByText(/payment inputs changed/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Review payment' }),
    ).not.toBeInTheDocument()
  })

  it('explains why review is disabled when offline or the node is blocked', () => {
    const view = renderSend(makeSendApp({ online: false }))
    expect(
      screen.getByRole('button', { name: 'Review payment' }),
    ).toBeDisabled()
    expect(
      screen.getByText(/Preparation and refresh are disabled/i),
    ).toBeInTheDocument()

    view.rerender(
      <AppContext.Provider
        value={makeSendApp({ nodeConnection: 'unreachable' })}
      >
        <SendView />
      </AppContext.Provider>,
    )
    expect(
      screen.getByText(/last node check reported unreachable/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Review payment' }),
    ).toBeDisabled()
  })

  it('explains insufficient funds without creating a review', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(100n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (Helm units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Review payment' }))

    await waitFor(() =>
      expect(screen.getByText(/insufficient/i)).toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: 'Review payment' }),
    ).not.toBeInTheDocument()
  })
})
