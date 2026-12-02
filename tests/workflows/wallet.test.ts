import 'fake-indexeddb/auto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  HelmHttpError,
  HelmIncompatibleResponseError,
  HelmTransportError,
} from '../../src/lib/helm/errors'
import type { CachedBalance } from '../../src/lib/storage/db'
import {
  isPreparationEnabled,
  preparePayment,
  refetchAndVerifyPlan,
  refreshAccount,
  WalletWorkflowError,
  type WalletHelmClient,
} from '../../src/lib/workflows/wallet'
import {
  ACCOUNT,
  NODE_PROFILE,
  iso,
  makeUtxo,
  openTestStorage,
  type TestStorage,
} from './fixtures'

const NOW = Date.parse('2026-12-01T12:00:00.000Z')
const RECIPIENT = 'cc'.repeat(32)

const storages: TestStorage[] = []

async function storage(): Promise<TestStorage> {
  const opened = await openTestStorage('helm-wallet-workflow')
  storages.push(opened)
  return opened
}

function client(overrides: Partial<WalletHelmClient> = {}): WalletHelmClient {
  return {
    getInfo: vi.fn(async () => ({ tip_height: 1n })),
    searchOutputs: vi.fn(async () => [makeUtxo(150n)]),
    ...overrides,
  }
}

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const opened of storages.splice(0)) {
    await opened.close()
  }
})

describe('refreshAccount', () => {
  it('caches the amount, UTXOs, and timestamp after a ready refresh', async () => {
    const opened = await storage()
    const utxos = [
      makeUtxo(150n, ACCOUNT.address, '11', 0),
      makeUtxo(75n, ACCOUNT.address, '22', 3),
    ]
    const fake = client({ searchOutputs: vi.fn(async () => utxos) })

    const result = await refreshAccount(ACCOUNT, NODE_PROFILE, {
      client: fake,
      cache: opened.repos.cache,
      now: () => NOW,
    })

    expect(result).toMatchObject({
      state: 'ready',
      reachable: true,
      compatible: true,
      ready: true,
    })
    expect(fake.getInfo).toHaveBeenCalledTimes(1)
    expect(fake.searchOutputs).toHaveBeenCalledTimes(1)
    expect(fake.searchOutputs).toHaveBeenCalledWith(
      ACCOUNT.address,
      expect.anything(),
    )

    const expected: CachedBalance = {
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '225',
      utxos,
      fetchedAt: iso(NOW),
      stale: false,
    }
    await expect(
      opened.repos.cache.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toEqual(expected)
    expect(result.cache).toEqual(expected)
    expect(isPreparationEnabled(expected)).toBe(true)
  })

  it('marks the cache stale and reports an unreachable node on transport failure', async () => {
    const opened = await storage()
    const priorUtxos = [makeUtxo(90n)]
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '90',
      utxos: priorUtxos,
      fetchedAt: '2026-11-30T00:00:00.000Z',
      stale: false,
    })
    const fake = client({
      getInfo: vi.fn(async () => {
        throw new HelmTransportError('The Helm node could not be reached')
      }),
    })

    const result = await refreshAccount(ACCOUNT, NODE_PROFILE, {
      client: fake,
      cache: opened.repos.cache,
      now: () => NOW,
    })

    expect(result).toMatchObject({
      state: 'unreachable',
      reachable: false,
      compatible: false,
      ready: false,
    })
    expect(fake.searchOutputs).not.toHaveBeenCalled()
    await expect(
      opened.repos.cache.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toEqual({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '90',
      utxos: priorUtxos,
      fetchedAt: '2026-11-30T00:00:00.000Z',
      stale: true,
    })
    expect(isPreparationEnabled(result.cache)).toBe(false)
  })

  it.each([
    ['incompatible payload', new HelmIncompatibleResponseError('bad info')],
    ['HTTP error', new HelmHttpError(503, 'node unavailable')],
  ])(
    'reports a reachable but incompatible node for an info %s',
    async (_label, error) => {
      const opened = await storage()
      const result = await refreshAccount(ACCOUNT, NODE_PROFILE, {
        client: client({
          getInfo: vi.fn(async () => {
            throw error
          }),
        }),
        cache: opened.repos.cache,
        now: () => NOW,
      })

      expect(result).toMatchObject({
        state: 'incompatible',
        reachable: true,
        compatible: false,
        ready: false,
      })
      expect(result.cache.stale).toBe(true)
      expect(result.error?.code).toBe('NODE_INCOMPATIBLE')
    },
  )

  it.each([
    [
      'transport',
      new HelmTransportError('outputs unavailable'),
      'unreachable',
      false,
    ],
    [
      'incompatible',
      new HelmIncompatibleResponseError('bad output'),
      'incompatible',
      true,
    ],
  ])(
    'marks cached state stale when the output search fails with %s',
    async (_label, error, state, reachable) => {
      const opened = await storage()
      const result = await refreshAccount(ACCOUNT, NODE_PROFILE, {
        client: client({
          searchOutputs: vi.fn(async () => {
            throw error
          }),
        }),
        cache: opened.repos.cache,
        now: () => NOW,
      })

      expect(result).toMatchObject({ state, reachable, ready: false })
      expect(result.cache.stale).toBe(true)
      expect(result.error).toBeInstanceOf(WalletWorkflowError)
    },
  )

  it('never calls the browser fetch implementation directly', async () => {
    const opened = await storage()
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    await refreshAccount(ACCOUNT, NODE_PROFILE, {
      client: client(),
      cache: opened.repos.cache,
      now: () => NOW,
    })

    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('preparePayment', () => {
  it('rejects an invalid recipient before any node request', async () => {
    const opened = await storage()
    const searchOutputs = vi.fn(async () => [makeUtxo(150n)])
    const fake = client({ searchOutputs })

    await expect(
      preparePayment({
        account: ACCOUNT,
        nodeProfile: NODE_PROFILE,
        recipient: 'zz',
        amount: 100n,
        client: fake,
        cache: opened.repos.cache,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYMENT' })
    expect(searchOutputs).not.toHaveBeenCalled()
  })

  it('reports cache write failures separately from node health', async () => {
    const opened = await storage()
    const put = vi.spyOn(opened.repos.cache, 'put').mockRejectedValueOnce(
      new Error('quota exceeded'),
    )
    const fake = client()

    const result = await refreshAccount(ACCOUNT, NODE_PROFILE, {
      client: fake,
      cache: opened.repos.cache,
      now: () => NOW,
    })

    expect(result.state).toBe('ready')
    expect(result.error).toMatchObject({ code: 'STORAGE_FAILURE' })
    expect(put).toHaveBeenCalledTimes(1)
  })

  it('plans from fresh UTXOs and exposes every review field', async () => {
    const opened = await storage()
    const utxos = [makeUtxo(150n)]
    const fake = client({ searchOutputs: vi.fn(async () => utxos) })

    const prepared = await preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: fake,
      cache: opened.repos.cache,
      now: () => NOW,
    })

    expect(prepared.review).toMatchObject({
      accountId: ACCOUNT.id,
      senderAddress: ACCOUNT.address,
      recipient: RECIPIENT,
      amount: '100',
      fee: '0',
      nodeProfileId: NODE_PROFILE.id,
      nodeName: NODE_PROFILE.name,
      networkLabel: NODE_PROFILE.networkLabel,
      reviewedAt: iso(NOW),
    })
    expect(prepared.review.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(prepared.review.fingerprint).toBe(prepared.plan.fingerprint)
    expect(prepared.review.outputs).toEqual(prepared.plan.outputs)
    expect(prepared.review.outputs[0]?.amount).toBe(100n)
    expect(prepared.review.outputs[1]?.amount).toBe(50n)
    expect(prepared.review.selectedUtxos).toEqual(utxos)

    await expect(
      opened.repos.cache.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toEqual({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '150',
      utxos,
      fetchedAt: iso(NOW),
      stale: false,
    })
  })

  it('refuses to prepare while the cached state is stale', async () => {
    const opened = await storage()
    await opened.repos.cache.put({
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      amount: '0',
      utxos: [],
      fetchedAt: iso(NOW),
      stale: true,
    })
    const fake = client()

    const attempt = preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: fake,
      cache: opened.repos.cache,
      now: () => NOW,
    })

    await expect(attempt).rejects.toMatchObject({
      name: 'WalletWorkflowError',
      code: 'PREPARATION_DISABLED',
    })
    expect(fake.searchOutputs).not.toHaveBeenCalled()
  })

  it('accepts decimal string amounts and rejects invalid ones locally', async () => {
    const opened = await storage()
    const prepared = await preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: '100',
      client: client(),
      cache: opened.repos.cache,
      now: () => NOW,
    })
    expect(prepared.plan.amount).toBe(100n)

    await expect(
      preparePayment({
        account: ACCOUNT,
        nodeProfile: NODE_PROFILE,
        recipient: RECIPIENT,
        amount: '-1',
        client: client(),
        cache: opened.repos.cache,
        now: () => NOW,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYMENT' })
  })

  it('does not reclassify a cache write failure as node incompatibility', async () => {
    const opened = await storage()
    vi.spyOn(opened.repos.cache, 'put').mockRejectedValueOnce(
      new Error('quota exceeded'),
    )

    await expect(
      preparePayment({
        account: ACCOUNT,
        nodeProfile: NODE_PROFILE,
        recipient: RECIPIENT,
        amount: 100n,
        client: client(),
        cache: opened.repos.cache,
        now: () => NOW,
      }),
    ).rejects.toMatchObject({ code: 'STORAGE_FAILURE' })
  })

  it('rejects any changed profile field before refetching', async () => {
    const opened = await storage()
    const searchOutputs = vi.fn<WalletHelmClient['searchOutputs']>(
      async () => [makeUtxo(150n, ACCOUNT.address, '11', 0)],
    )
    const prepared = await preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: client({ searchOutputs }),
      cache: opened.repos.cache,
      now: () => NOW,
    })
    const callsBeforeRefetch = searchOutputs.mock.calls.length

    for (const currentProfile of [
      { ...NODE_PROFILE, name: 'Renamed node' },
      { ...NODE_PROFILE, dedicated: false },
    ]) {
      await expect(
        refetchAndVerifyPlan(prepared, {
          client: client({ searchOutputs }),
          currentProfile,
          now: () => NOW,
        }),
      ).rejects.toMatchObject({ code: 'PROFILE_CHANGED' })
    }
    expect(searchOutputs).toHaveBeenCalledTimes(callsBeforeRefetch)
  })

  it('invalidates a prepared payment when refetched UTXOs change the fingerprint', async () => {
    const opened = await storage()
    const original = [makeUtxo(150n, ACCOUNT.address, '11', 0)]
    const replaced = [
      makeUtxo(90n, ACCOUNT.address, '11', 0),
      makeUtxo(150n, ACCOUNT.address, '22', 1),
    ]
    const searchOutputs = vi
      .fn<WalletHelmClient['searchOutputs']>()
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(replaced)

    const prepared = await preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: client({ searchOutputs }),
      cache: opened.repos.cache,
      now: () => NOW,
    })

    await expect(
      refetchAndVerifyPlan(prepared, {
        client: client({ searchOutputs }),
        cache: opened.repos.cache,
        now: () => NOW + 1_000,
      }),
    ).rejects.toMatchObject({
      name: 'WalletWorkflowError',
      code: 'PLAN_CHANGED',
    })

    await expect(
      opened.repos.cache.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({
      utxos: replaced,
      stale: false,
      fetchedAt: iso(NOW + 1_000),
    })
  })

  it('keeps a prepared payment valid when the refetched fingerprint matches', async () => {
    const opened = await storage()
    const utxos = [makeUtxo(150n, ACCOUNT.address, '11', 0)]
    const searchOutputs = vi.fn<WalletHelmClient['searchOutputs']>(
      async () => utxos,
    )
    const prepared = await preparePayment({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: client({ searchOutputs }),
      cache: opened.repos.cache,
      now: () => NOW,
    })

    const rechecked = await refetchAndVerifyPlan(prepared, {
      client: client({ searchOutputs }),
      cache: opened.repos.cache,
      now: () => NOW + 2_000,
    })

    expect(rechecked.review.fingerprint).toBe(prepared.review.fingerprint)
    expect(rechecked.review.reviewedAt).toBe(iso(NOW + 2_000))
  })
})
