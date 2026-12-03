import 'fake-indexeddb/auto'

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { makeAppContext } from '../app/appFixture'
import { SendView } from '../../src/features/send/SendView'
import { computeTransactionHash } from '../../src/lib/helm/transaction'
import { parseTransaction } from '../../src/lib/helm/json'
import type { OutputEntry } from '../../src/lib/helm/types'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import { newAccountRecord } from '../../src/lib/vault/accounts'
import { VaultService } from '../../src/lib/vault/service'
import type { VaultAccountSecretRecord } from '../../src/lib/vault/types'
import {
  NODE_PROFILE,
  makeUtxo,
  openTestStorage,
  type TestStorage,
} from '../workflows/fixtures'

const PASSWORD = 'correct horse battery'
const RECIPIENT = 'cc'.repeat(32)
const INFO = {
  tip_hash: 'aa'.repeat(32),
  tip_height: 10,
  available_supply: 1_000_000,
  public_key: 'bb'.repeat(32),
  peers: [],
  cummulative_difficulty: 'dd'.repeat(32),
}

type TransactionMode = 'success' | 'unknown' | 'rejected'

let storage: TestStorage
let vault: VaultService
let secretRecord: VaultAccountSecretRecord
let app: ReturnType<typeof makeAppContext>['app']
let outputs: OutputEntry[]
let transactionMode: TransactionMode
let transactionDelay: Promise<void> | null
let transactionPosts: number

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

function stubNode(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/helm/outputs/search') {
        return jsonResponse(outputs.map(outputJson))
      }
      if (url === '/api/helm/info') {
        return jsonResponse(INFO)
      }
      if (url === '/api/helm/transactions' && init?.method === 'POST') {
        transactionPosts += 1
        if (transactionDelay !== null) {
          await transactionDelay
        }
        if (transactionMode === 'rejected') {
          return new Response(
            JSON.stringify({ error: { message: 'rejected by test node' } }),
            { status: 400, headers: { 'content-type': 'application/json' } },
          )
        }
        if (transactionMode === 'unknown') {
          return new Response('ambiguous failure', { status: 500 })
        }
        const transaction = parseTransaction(String(init.body))
        const hash = computeTransactionHash(transaction)
        return new Response(JSON.stringify(Array.from(hash)), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response('not found', { status: 404 })
    }),
  )
}

function renderSend() {
  return render(
    <AppContext.Provider value={app}>
      <SendView />
    </AppContext.Provider>,
  )
}

async function preparePaymentView(): Promise<void> {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (Helm units)'), '400')
  await user.click(screen.getByRole('button', { name: 'Review payment' }))
  await screen.findByRole('heading', { name: 'Review payment' })
}

beforeEach(async () => {
  storage = await openTestStorage('helm-send-submit-test')
  vault = await VaultService.open({ db: storage.db })
  secretRecord = await newAccountRecord('Sender', {
    id: 'account-sender',
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  await vault.create({ password: PASSWORD, account: secretRecord })
  await vault.unlock(PASSWORD)

  const account = {
    id: secretRecord.id,
    name: secretRecord.name,
    publicKeyHex: secretRecord.publicKeyHex,
    address: secretRecord.address,
    createdAt: secretRecord.createdAt,
  }
  outputs = [makeUtxo(1_000n, account.address)]
  transactionMode = 'success'
  transactionDelay = null
  transactionPosts = 0
  stubNode()
  Object.defineProperty(navigator, 'locks', {
    value: {
      request: async (
        _name: string,
        _options: unknown,
        callback: () => Promise<unknown>,
      ) => callback(),
    },
    configurable: true,
  })

  app = makeAppContext({
    services: {
      db: storage.db,
      repos: storage.repos,
      vault,
      sync: createInMemoryVaultSync(),
    },
    accounts: [account],
    selectedAccountId: account.id,
    selectedAccount: account,
    profiles: [NODE_PROFILE],
    selectedProfileId: NODE_PROFILE.id,
    selectedProfile: NODE_PROFILE,
    online: true,
    nodeConnection: 'idle',
  }).app
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await vault.close()
  await storage.close()
})

describe('payment submission', () => {
  it('signs once, broadcasts once, and records a submitted payment', async () => {
    const user = userEvent.setup()
    renderSend()
    await preparePaymentView()

    await user.click(screen.getByRole('button', { name: 'Confirm and send' }))
    await screen.findByRole('heading', { name: 'Transaction submitted' })

    expect(transactionPosts).toBe(1)
    const records = await storage.repos.activity.list()
    expect(records).toHaveLength(1)
    expect(records[0]?.status).toBe('submitted')
    expect(records[0]?.transactionHash).toMatch(/^[0-9a-f]{64}$/)
    expect(app.notifyActivityChanged).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/No confirmations reported/)).toBeInTheDocument()
    expect(screen.getByText(/accepted this payment/i)).toBeInTheDocument()
    expect(screen.getByText(/not confirmed yet/i)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Prepare another payment' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('blocks a double click from creating a second broadcast', async () => {
    renderSend()
    await preparePaymentView()

    let release!: () => void
    transactionDelay = new Promise((resolve) => {
      release = resolve
    })
    const button = screen.getByRole('button', { name: 'Confirm and send' })
    fireEvent.click(button)
    fireEvent.click(button)
    release()

    await screen.findByRole('heading', { name: 'Transaction submitted' })
    expect(transactionPosts).toBe(1)
    const records = await storage.repos.activity.list()
    expect(records).toHaveLength(1)
  })

  it('records an ambiguous failure as submission_unknown without retry', async () => {
    const user = userEvent.setup()
    transactionMode = 'unknown'
    renderSend()
    await preparePaymentView()

    await user.click(screen.getByRole('button', { name: 'Confirm and send' }))
    await screen.findByRole('heading', {
      name: 'Submission outcome unknown',
    })

    const records = await storage.repos.activity.list()
    expect(records[0]?.status).toBe('submission_unknown')
    expect(
      screen.queryByRole('button', { name: /retry|rebroadcast/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/could not confirm whether the node accepted/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/may have been accepted/i)).toBeInTheDocument()
    expect(screen.getByText(/Do not retry this signed payload/)).toBeInTheDocument()
    expect(
      screen.getByText(/do not create an immediate duplicate/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Prepare another payment' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Only prepare another payment if Sent payments/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('records a definitive rejection with safe next steps', async () => {
    const user = userEvent.setup()
    transactionMode = 'rejected'
    renderSend()
    await preparePaymentView()

    await user.click(screen.getByRole('button', { name: 'Confirm and send' }))
    await screen.findByRole('heading', { name: 'Transaction rejected' })

    const records = await storage.repos.activity.list()
    expect(records[0]?.status).toBe('rejected')
    expect(screen.getByText(/definitively rejected/i)).toBeInTheDocument()
    expect(screen.getByText(/Nothing was accepted/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Prepare another payment' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'View sent payments' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/HTTP\s*\d/)).not.toBeInTheDocument()
  })

  it('returns to review when the UTXO set changes before signing', async () => {
    const user = userEvent.setup()
    renderSend()
    await preparePaymentView()

    outputs = [makeUtxo(900n, secretRecord.address, '22')]
    await user.click(screen.getByRole('button', { name: 'Confirm and send' }))

    await waitFor(() =>
      expect(screen.getByText(/UTXOs changed|available UTXOs/i)).toBeInTheDocument(),
    )
    expect(transactionPosts).toBe(0)
    expect(await storage.repos.activity.list()).toHaveLength(0)
    expect(
      screen.getByRole('heading', { name: 'Review payment' }),
    ).toBeInTheDocument()
  })
})
