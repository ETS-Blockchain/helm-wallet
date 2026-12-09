import { describe, expect, it, vi } from 'vitest'

import type { FeeEstimate, UtxoPage, WalletOutputEntry } from '../../src/lib/helm/types'
import {
  applySuggestedFee,
  estimateVsize,
  suggestedFeeFor,
} from '../../src/lib/workflows/fees'
import type { FeeClient } from '../../src/lib/workflows/fees'
import { ACCOUNT, NODE_PROFILE, makeUtxo } from './fixtures'

const ZERO_32 = '00'.repeat(32)
const RECIPIENT = 'cc'.repeat(32)

function page(entries: WalletOutputEntry[]): UtxoPage {
  return { items: entries, next_cursor: null }
}

function walletEntry(amount: bigint, index = 0): WalletOutputEntry {
  const entry = makeUtxo(amount, ACCOUNT.address, '11', index)
  return {
    id: entry.id,
    output: {
      version: 1,
      amount,
      data: ZERO_32,
      commitment: ACCOUNT.address,
    },
    spent_in_mempool: false,
    pending: false,
  }
}

function feeEstimate(overrides: Partial<FeeEstimate> = {}): FeeEstimate {
  return {
    mempool_size: 1,
    mempool_vsize: 200n,
    min_fee_rate: 0,
    median_fee_rate: 1,
    max_fee_rate: 2,
    suggested_fee_rate: 1,
    suggested_fee: null,
    ...overrides,
  }
}

function client(
  entries: WalletOutputEntry[],
  estimates: FeeEstimate[],
): FeeClient & { getFeeEstimate: ReturnType<typeof vi.fn> } {
  return {
    getAddressUtxos: vi.fn(async () => page(entries)),
    getFeeEstimate: vi.fn(async () => {
      const next = estimates.shift()
      if (next === undefined) {
        throw new Error('unexpected fee request')
      }
      return next
    }),
  }
}

describe('fee estimation', () => {
  it('uses 81 vB per V1 input and 73 vB per output', () => {
    expect(estimateVsize(2, 3)).toBe(BigInt(2 * 81 + 3 * 73))
  })

  it('prefers the node absolute fee, then the ceiling of the rate', () => {
    expect(
      suggestedFeeFor(
        { suggested_fee: 375n, suggested_fee_rate: 99 },
        250n,
      ),
    ).toEqual({ fee: 375n, source: 'node' })
    expect(
      suggestedFeeFor(
        { suggested_fee: null, suggested_fee_rate: 1.5 },
        250n,
      ),
    ).toEqual({ fee: 375n, source: 'ceiling' })
    expect(
      suggestedFeeFor(
        { suggested_fee: null, suggested_fee_rate: 0 },
        250n,
      ),
    ).toEqual({ fee: 0n, source: 'zero' })
  })

  it('applies the node suggested fee for the planned vsize', async () => {
    const fake = client([walletEntry(1000n)], [
      feeEstimate({ suggested_fee: 300n, suggested_fee_rate: 1.5 }),
    ])

    const applied = await applySuggestedFee({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: fake,
    })

    expect(applied).toMatchObject({
      fee: 300n,
      source: 'node',
      inputCount: 1,
      outputCount: 2,
      vsize: estimateVsize(1, 2),
    })
  })

  it('recomputes once when the fee changes the selected input count', async () => {
    const fake = client(
      [walletEntry(100n, 0), walletEntry(100n, 1)],
      [
        feeEstimate({ suggested_fee: 50n }),
        feeEstimate({ suggested_fee: 60n, suggested_fee_rate: 0.2 }),
      ],
    )

    const applied = await applySuggestedFee({
      account: ACCOUNT,
      nodeProfile: NODE_PROFILE,
      recipient: RECIPIENT,
      amount: 100n,
      client: fake,
    })

    expect(applied.inputCount).toBe(2)
    expect(applied.fee).toBe(60n)
    expect(fake.getFeeEstimate).toHaveBeenCalledTimes(2)
    expect(fake.getFeeEstimate.mock.calls[1]?.[0]).toBe(
      estimateVsize(2, 2),
    )
  })

  it('fails when the account has no spendable outputs', async () => {
    const fake = client([], [])

    await expect(
      applySuggestedFee({
        account: ACCOUNT,
        nodeProfile: NODE_PROFILE,
        recipient: RECIPIENT,
        amount: 100n,
        client: fake,
      }),
    ).rejects.toThrow(/no spendable outputs/i)
  })
})
