import 'fake-indexeddb/auto'

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import { AppContext } from '../../src/app/appContext'
import { SendView } from '../../src/features/send/SendView'
import { SubmissionResultView } from '../../src/features/send/SubmissionResultView'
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
    spent_in_mempool: false,
    pending: false,
  }
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function stubNode(
  outputs: OutputEntry[] = [makeUtxo(1_000_000n)],
  fees: { suggested_fee: number | null; suggested_fee_rate: number } = {
    suggested_fee: 300,
    suggested_fee_rate: 1,
  },
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      void init
      const url = String(input)
      if (
        url.startsWith('/api/helm/addresses/') &&
        url.includes('/utxos')
      ) {
        return jsonResponse({
          items: outputs.map(outputJson),
          next_cursor: null,
        })
      }
      if (url === '/api/helm/health') {
        return jsonResponse({
          status: 'ok',
          syncing: false,
          needs_reindex: false,
          tip_height: 1,
          tip_hash: null,
        })
      }
      if (url.startsWith('/api/helm/fees')) {
        return jsonResponse({
          mempool_size: 1,
          mempool_vsize: 200,
          min_fee_rate: 0,
          median_fee_rate: 1,
          max_fee_rate: 2,
          suggested_fee_rate: fees.suggested_fee_rate,
          suggested_fee: fees.suggested_fee,
        })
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
  await user.type(screen.getByLabelText('To'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount'), '0.4')
  await user.click(screen.getByRole('button', { name: 'Review' }))
  await screen.findByRole('heading', { name: 'You send' })
}

beforeEach(async () => {
  storage = await openTestStorage('helm-send-view-test')
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await storage.close()
})

describe('send form', () => {
  it('uses plain labels and exposes Paste, Scan, Max, and Review', () => {
    renderSend(makeSendApp())

    expect(screen.getByLabelText('To')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Paste' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Max' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument()
    expect(screen.queryByText(/units|whole units/i)).not.toBeInTheDocument()
  })

  it('puts To and Amount before any account or node information', () => {
    renderSend(makeSendApp())

    const to = screen.getByLabelText('To')
    const amount = screen.getByLabelText('Amount')
    expect(
      to.compareDocumentPosition(amount) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.queryByText(ACCOUNT.address)).not.toBeInTheDocument()
    expect(screen.queryByText(NODE_PROFILE.name)).not.toBeInTheDocument()
    expect(screen.queryByText(NODE_PROFILE.networkLabel)).not.toBeInTheDocument()
  })

  it('accepts up to six decimals and rejects a seventh inline', async () => {
    const user = userEvent.setup()
    renderSend(makeSendApp())

    const amount = screen.getByLabelText('Amount')
    await user.type(amount, '1.2345678')
    await user.tab()

    expect(
      await screen.findByText('Use up to 6 decimals.'),
    ).toBeInTheDocument()
    expect(amount).toHaveAttribute('aria-invalid', 'true')
  })

  it('rejects zero and negative amounts with a specific fix', async () => {
    const user = userEvent.setup()
    renderSend(makeSendApp())
    const amount = screen.getByLabelText('Amount')

    await user.type(amount, '0')
    await user.tab()
    expect(
      await screen.findByText('Enter an amount greater than 0.'),
    ).toBeInTheDocument()

    await user.clear(amount)
    await user.type(amount, '-1.5')
    await user.tab()
    expect(
      await screen.findByText('Enter an amount greater than 0.'),
    ).toBeInTheDocument()
  })

  it('fills Max with the exact balance using integer micro-helm', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1235789',
      spendableAmount: '1235789',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    await waitFor(() =>
      expect(screen.getByText('1.235789')).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: 'Max' }))
    expect(screen.getByLabelText('Amount')).toHaveValue('1.235789')
  })

  it('rejects an amount over the balance inline', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    const amount = screen.getByLabelText('Amount')
    await waitFor(() => expect(screen.getByText('1.00')).toBeInTheDocument())
    await user.type(amount, '2')
    await user.tab()

    expect(
      await screen.findByText(/This is more than your balance/),
    ).toBeInTheDocument()
  })

  it('validates the recipient on blur and focuses it on review', async () => {
    const user = userEvent.setup()
    const fetchMock = stubNode()
    renderSend(makeSendApp())

    const to = screen.getByLabelText('To')
    await user.type(to, 'not-hex')
    await user.tab()
    expect(
      await screen.findByText(
        'Enter a 64-character address, a 128-character data-tagged address, or pick a saved name.',
      ),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await waitFor(() => expect(to).toHaveFocus())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('prepares a zero-fee review with To, Amount, Fee, Total, and Send', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)])
    const app = makeSendApp()
    renderSend(app)

    await prepareReview(user)

    expect(screen.getAllByText('0.40').length).toBeGreaterThan(0)
    expect(screen.getAllByText('0.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('To').length).toBeGreaterThan(0)
    expect(screen.getByText(/can.t be undone/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
    expect(screen.getByText('Signed on this device')).toBeInTheDocument()
    expect(screen.queryByText(NODE_PROFILE.name)).not.toBeInTheDocument()
  })

  it('includes an optional fee in the review and total', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('To'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.type(screen.getByLabelText('Fee'), '0.05')
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await screen.findByRole('heading', { name: 'You send' })

    expect(screen.getAllByText('0.05').length).toBeGreaterThan(0)
    expect(screen.getAllByText('0.45').length).toBeGreaterThan(0)
  })

  it('fills Max with the balance minus the optional fee', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    await waitFor(() => expect(screen.getByText('1.00')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Fee'), '0.05')
    await user.click(screen.getByRole('button', { name: 'Max' }))

    expect(screen.getByLabelText('Amount')).toHaveValue('0.95')
  })

  it('fills Max from Spendable, not the total Balance', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '2000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '1000000',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    await waitFor(() => expect(screen.getByText('1.00')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Max' }))

    expect(screen.getByLabelText('Amount')).toHaveValue('1.00')
  })

  it('applies an absolute suggested fee without auto-adding one', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)])
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    expect(screen.getByLabelText('Fee')).toHaveValue('')
    await user.type(screen.getByLabelText('To'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.click(
      screen.getByRole('button', { name: 'Apply suggested fee' }),
    )

    await waitFor(() =>
      expect(screen.getByLabelText('Fee')).toHaveValue('0.0003'),
    )
    expect(screen.getByText(/Suggested fee applied/i)).toBeInTheDocument()
  })

  it('refreshes a migrated cache before applying a suggested fee', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)])
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '0',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: false,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: true,
      epoch: 0,
    })
    renderSend(makeSendApp())

    const apply = screen.getByRole('button', { name: 'Apply suggested fee' })
    expect(apply).toBeEnabled()
    await user.type(screen.getByLabelText('To'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.click(apply)

    await waitFor(() =>
      expect(screen.getByLabelText('Fee')).toHaveValue('0.0003'),
    )
  })

  it('leaves the fee at zero when the node suggests none', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)], {
      suggested_fee: null,
      suggested_fee_rate: 0,
    })
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('To'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.click(
      screen.getByRole('button', { name: 'Apply suggested fee' }),
    )

    await waitFor(() =>
      expect(
        screen.getByText(/node suggests no fee/i),
      ).toBeInTheDocument(),
    )
    expect(screen.getByLabelText('Fee')).toHaveValue('')
  })

  it('blocks sending and explains a quarantined node', async () => {
    stubNode([makeUtxo(1_000_000n)])
    renderSend(makeSendApp({ nodeConnection: 'quarantined' }))

    expect(
      await screen.findByText(/node requires a reindex/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
  })

  it('allows reads and review while the node is syncing', async () => {
    stubNode([makeUtxo(1_000_000n)])
    renderSend(
      makeSendApp({ nodeConnection: 'ready', nodeSyncing: true }),
    )

    expect(screen.queryByText(/node requires a reindex/i)).toBeNull()
    await prepareReview(userEvent.setup())
    expect(
      screen.getByRole('heading', { name: 'You send' }),
    ).toBeInTheDocument()
  })

  it('rejects a fee larger than the balance inline', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '1000000',
      spendableAmount: '1000000',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-03T12:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    renderSend(makeSendApp())

    const fee = screen.getByLabelText('Fee')
    await waitFor(() => expect(screen.getByText('1.00')).toBeInTheDocument())
    await user.type(fee, '2')
    await user.tab()

    expect(
      await screen.findByText(/or less for the fee/i),
    ).toBeInTheDocument()
    expect(fee).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows a saved name with the short address in review', async () => {
    const user = userEvent.setup()
    await storage.repos.recipients.create({ label: 'Alice', address: RECIPIENT })
    stubNode([makeUtxo(1_000_000n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('To'), 'Alice')
    await user.tab()
    expect(screen.getByLabelText('To')).toHaveValue(RECIPIENT)

    await user.type(screen.getByLabelText('Amount'), '0.4')
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await screen.findByRole('heading', { name: 'You send' })

    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('cccccc…cccccc')).toBeInTheDocument()
  })

  it('restores a saved data-tagged recipient payload', async () => {
    const user = userEvent.setup()
    const data = '01'.repeat(32)
    const commitment = 'dd'.repeat(32)
    await storage.repos.recipients.create({
      label: 'Bob',
      address: `${data}${commitment}`,
    })
    stubNode([makeUtxo(1_000_000n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('To'), 'Bob')
    await user.tab()

    await waitFor(() =>
      expect(screen.getByLabelText('To')).toHaveValue(`${data}${commitment}`),
    )
  })

  it('invalidates a stored review when the amount changes', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000_000n)])
    const app = makeSendApp()
    render(
      <AppContext.Provider value={app}>
        <DraftHarness app={app} />
      </AppContext.Provider>,
    )

    const recipient = screen.getByLabelText('Harness recipient')
    const amount = screen.getByLabelText('Harness amount')
    await user.type(recipient, RECIPIENT)
    await user.type(amount, '0.4')
    await user.click(screen.getByRole('button', { name: 'Harness review' }))
    await waitFor(() =>
      expect(screen.getByTestId('draft-state')).toHaveTextContent('prepared'),
    )

    await user.clear(amount)
    await user.type(amount, '0.5')
    expect(screen.getByTestId('draft-state')).toHaveTextContent('stale')
  })

  it('disables Review offline and states the reason', () => {
    renderSend(makeSendApp({ online: false }))

    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
    expect(
      screen.getByText(/offline\. Sending is paused/i),
    ).toBeInTheDocument()
  })

  it('disables Review when the wallet service is unreachable', () => {
    renderSend(makeSendApp({ nodeConnection: 'unreachable' }))

    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
    expect(
      screen.getByText(/Can't reach the wallet service/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('refreshes a stale balance before review', async () => {
    const user = userEvent.setup()
    await storage.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '0',
      spendableAmount: '0',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-01T00:00:00.000Z',
      stale: true,
      epoch: 0,
    })
    stubNode([makeUtxo(1_000_000n)])
    renderSend(makeSendApp())

    expect(
      await screen.findByText(/Refresh the balance before sending/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() =>
      expect(screen.getByText('1.00')).toBeInTheDocument(),
    )
  })

  it('explains insufficient funds without creating a review', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(100n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('To'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount'), '400')
    await user.click(screen.getByRole('button', { name: 'Review' }))

    await waitFor(() =>
      expect(screen.getByText(/insufficient/i)).toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: 'You send' }),
    ).not.toBeInTheDocument()
  })
})

describe('submission result', () => {
  const record: ActivityRecord = {
    id: 'activity-1',
    planFingerprint: 'aa'.repeat(32),
    transactionHash: 'bb'.repeat(32),
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    recipient: RECIPIENT,
    amount: '5000000',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: '2026-12-03T12:00:00.000Z',
    updatedAt: '2026-12-03T12:00:00.000Z',
  }

  it('shows Payment sent, Pending, and two actions', async () => {
    render(
      <AppContext.Provider value={makeSendApp()}>
        <SubmissionResultView
          result={{ record, outcome: 'submitted', transactionHash: record.transactionHash }}
          recipientLabel={null}
          onReset={vi.fn()}
        />
      </AppContext.Provider>,
    )

    expect(
      screen.getByRole('heading', { name: 'Payment sent' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View activity' })).toHaveAttribute(
      'href',
      '#/activity',
    )
    expect(screen.getByRole('button', { name: 'Send another' })).toBeVisible()
    expect(screen.getByText('5.00')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Payment sent')
  })

  it('offers to save an unsaved recipient after a successful send', async () => {
    const user = userEvent.setup()
    const save = vi.fn(async () => undefined)
    render(
      <AppContext.Provider value={makeSendApp()}>
        <SubmissionResultView
          result={{ record, outcome: 'submitted', transactionHash: record.transactionHash }}
          recipientLabel={null}
          onReset={vi.fn()}
          onSaveRecipient={save}
        />
      </AppContext.Provider>,
    )

    expect(screen.getByText('Save this recipient?')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Save this recipient?'), 'Alice')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('Alice')
    expect(await screen.findByText(/Saved as/)).toBeInTheDocument()
  })
})
