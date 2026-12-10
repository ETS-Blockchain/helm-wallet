import { describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_SWEEP_TTL_MS,
  UtxoSweepCache,
  type SweepBreakdown,
} from '../../src/lib/workflows/sweep-cache'
import { readAccountBalance } from '../../src/lib/workflows/wallet'
import type { OutputEntry, WalletOutputEntry } from '../../src/lib/helm/types'

const ADDRESSES = [
  { address: 'aa'.repeat(32), data: '00'.repeat(32) },
  { address: 'bb'.repeat(32), data: '01'.repeat(32) },
]

function entry(
  index: number,
  commitment: string,
  data = '00'.repeat(32),
): OutputEntry {
  return {
    id: { tx_hash: '11'.repeat(32), index },
    output: {
      version: 1,
      amount: 1_000n + BigInt(index),
      data,
      commitment,
    },
  }
}

function breakdown(utxos: OutputEntry[]): SweepBreakdown {
  return {
    balance: 100n,
    spendable: 100n,
    mempoolSpent: 0n,
    unsupported: 0n,
    spendableUtxos: utxos,
  }
}

/** The node listing shape wraps the same output with wallet-only flags. */
function listed(value: OutputEntry): WalletOutputEntry {
  return { ...value, spent_in_mempool: false, pending: false }
}

function page(entries: WalletOutputEntry[]) {
  return { items: entries, next_cursor: null }
}

function utxoClient(utxos: (address: string) => OutputEntry[]) {
  const getAddressUtxos = vi.fn(async (address: string) =>
    page(utxos(address).map(listed)),
  )
  return { getAddressUtxos }
}

describe('UtxoSweepCache', () => {
  it('serves a value inside the TTL and expires it after', () => {
    let clock = 1_000
    const cache = new UtxoSweepCache({ ttlMs: 10_000, now: () => clock })
    const key = UtxoSweepCache.keyFor(ADDRESSES, 'node-a')
    cache.write(key, breakdown([entry(0, 'cc'.repeat(32))]))

    expect(cache.read(key)?.spendableUtxos).toHaveLength(1)
    clock += DEFAULT_SWEEP_TTL_MS
    expect(cache.read(key)).toBe(null)
  })

  it('separates keys for different address sets', () => {
    const cache = new UtxoSweepCache({ ttlMs: 10_000 })
    const first = UtxoSweepCache.keyFor([ADDRESSES[0]!], 'node-a')
    const second = UtxoSweepCache.keyFor(ADDRESSES, 'node-a')
    const otherNode = UtxoSweepCache.keyFor(ADDRESSES, 'node-b')
    cache.write(first, breakdown([entry(0, 'cc'.repeat(32))]))
    expect(cache.read(first)?.spendableUtxos).toHaveLength(1)
    expect(cache.read(second)).toBe(null)
    // The same addresses on a different node must never share a sweep.
    expect(cache.read(otherNode)).toBe(null)
  })

  it('drops everything on clear', () => {
    const cache = new UtxoSweepCache({ ttlMs: 10_000 })
    const key = UtxoSweepCache.keyFor(ADDRESSES, 'node-a')
    cache.write(key, breakdown([entry(0, 'cc'.repeat(32))]))
    cache.clear()
    expect(cache.read(key)).toBe(null)
  })
})

describe('readAccountBalance sweep sharing', () => {
  it('reuses one sweep for a second read inside the TTL', async () => {
    const cache = new UtxoSweepCache({ ttlMs: 10_000 })
    const client = utxoClient((address) =>
      address === ADDRESSES[0]!.address
        ? [entry(0, ADDRESSES[0]!.address, ADDRESSES[0]!.data)]
        : [entry(1, ADDRESSES[1]!.address, ADDRESSES[1]!.data)],
    )

    const first = await readAccountBalance(client, ADDRESSES, undefined, {
      sweepCache: cache,
    })
    const second = await readAccountBalance(client, ADDRESSES, undefined, {
      sweepCache: cache,
    })

    expect(first.spendable).toBe(second.spendable)
    expect(first.spendableUtxos).toHaveLength(2)
    // Two addresses but only one sweep: the second read never hit the network.
    expect(client.getAddressUtxos).toHaveBeenCalledTimes(ADDRESSES.length)
  })

  it('reads the node whenever no cache is passed', async () => {
    const client = utxoClient((address) => [
      entry(0, address, ADDRESSES.find((item) => item.address === address)?.data ?? '00'.repeat(32)),
    ])
    await readAccountBalance(client, ADDRESSES)
    await readAccountBalance(client, ADDRESSES)
    expect(client.getAddressUtxos).toHaveBeenCalledTimes(ADDRESSES.length * 2)
  })

  it('never reuses a sweep after clear', async () => {
    const cache = new UtxoSweepCache({ ttlMs: 10_000 })
    const client = utxoClient((address) => [
      entry(0, address, ADDRESSES.find((item) => item.address === address)?.data ?? '00'.repeat(32)),
    ])
    await readAccountBalance(client, ADDRESSES, undefined, { sweepCache: cache })
    cache.clear()
    await readAccountBalance(client, ADDRESSES, undefined, { sweepCache: cache })
    expect(client.getAddressUtxos).toHaveBeenCalledTimes(ADDRESSES.length * 2)
  })
})
