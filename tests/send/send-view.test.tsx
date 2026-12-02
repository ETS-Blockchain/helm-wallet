import 'fake-indexeddb/auto'

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import { AppContext } from '../../src/app/appContext'
import { SendView } from '../../src/features/send/SendView'
import type { OutputEntry } from '../../src/lib/helm/types'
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

let storage: TestStorage

function makeSendApp(
  overrides: Partial<AppContextValue> = {},
): AppContextValue {
  const { app } = makeAppContext({
    services: {
      db: storage.db,
      repos: storage.repos,
      vault: {} as unknown as VaultService,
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

beforeEach(async () => {
  storage = await openTestStorage('helm-send-view-test')
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await storage.close()
})

describe('send preparation view', () => {
  it('prepares a zero-fee review with change and input count', async () => {
    const user = userEvent.setup()
    const fetchMock = stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    renderSend(app)

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (integer units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))

    await screen.findByRole('heading', { name: 'Review payment' })
    expect(screen.getByText('400 units')).toBeInTheDocument()
    expect(screen.getByText('600 units')).toBeInTheDocument()
    expect(screen.getByText('0 units')).toBeInTheDocument()
    expect(screen.getByText('1 UTXO')).toBeInTheDocument()
    expect(screen.getByText('Local node')).toBeInTheDocument()
    expect(screen.getByText(/testnet \(user-assigned\)/)).toBeInTheDocument()

    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/helm/outputs/search')
    expect(init?.headers).toMatchObject({
      'X-Helm-Node-URL': NODE_PROFILE.baseUrl,
    })
  })

  it('rejects invalid recipient and amount without contacting the node', async () => {
    const user = userEvent.setup()
    const fetchMock = stubNode()
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('Recipient address'), 'not-hex')
    await user.type(screen.getByLabelText('Amount (integer units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    expect(
      screen.getByText(/64-character hexadecimal recipient/i),
    ).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Recipient address'))
    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.clear(screen.getByLabelText('Amount (integer units)'))
    await user.type(screen.getByLabelText('Amount (integer units)'), '1.5')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    expect(screen.getByText(/positive integer amount/i)).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Amount (integer units)'))
    await user.type(
      screen.getByLabelText('Amount (integer units)'),
      '18446744073709551616',
    )
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    expect(
      screen.getByText(/no greater than 18446744073709551615/i),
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
    })
    const fetchMock = stubNode([makeUtxo(1_000n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (integer units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    expect(
      await screen.findByText(/Refresh node data before preparing another payment/i),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Refresh node data' }))
    await screen.findByText('Node data refreshed.')
    expect(screen.getByText(/1000 units/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    await screen.findByRole('heading', { name: 'Review payment' })
  })

  it('invalidates a review when the selected profile changes', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(1_000n)])
    const app = makeSendApp()
    const view = renderSend(app)

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (integer units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))
    await screen.findByRole('heading', { name: 'Review payment' })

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

  it('explains insufficient funds without creating a review', async () => {
    const user = userEvent.setup()
    stubNode([makeUtxo(100n)])
    renderSend(makeSendApp())

    await user.type(screen.getByLabelText('Recipient address'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (integer units)'), '400')
    await user.click(screen.getByRole('button', { name: 'Prepare payment' }))

    await waitFor(() =>
      expect(screen.getByText(/insufficient/i)).toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: 'Review payment' }),
    ).not.toBeInTheDocument()
  })
})
