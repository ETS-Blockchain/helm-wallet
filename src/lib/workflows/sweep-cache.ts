import type { Hex32, OutputEntry } from '../helm/types'

/**
 * A short-lived, in-memory holder for one account's balance breakdown.
 *
 * Fee suggestion and payment review each need the same sweep moments apart. The
 * cache removes that duplicate network work inside a single send draft. It is
 * never persisted, never shared across drafts, and never consulted by the
 * pre-broadcast verification, which must always read the node afresh.
 *
 * It stores the whole breakdown, not just the Spendable outputs: a cached read
 * has to stay as truthful as a network read, including the Mempool-spent and
 * Unsupported components that cannot be derived from the Spendable entries.
 */
export interface SweepCacheOptions {
  ttlMs: number
  now?: () => number
}

export interface SweepBreakdown {
  balance: bigint
  spendable: bigint
  mempoolSpent: bigint
  unsupported: bigint
  spendableUtxos: OutputEntry[]
}

export interface SweepResult {
  breakdown: SweepBreakdown
  fetchedAt: number
}

export class UtxoSweepCache {
  private readonly ttlMs: number
  private readonly now: () => number
  private readonly entries = new Map<string, SweepResult>()

  constructor(options: SweepCacheOptions) {
    this.ttlMs = options.ttlMs
    this.now = options.now ?? Date.now
  }

  /**
   * Stable key for the read: owned addresses plus the node the read came from.
   * Two profiles can share an address set, so the node must be part of it.
   */
  static keyFor(
    addresses: readonly { address: Hex32; data: Hex32 }[],
    nodeIdentity: string,
  ): string {
    const set = addresses
      .map((address) => `${address.address}:${address.data}`)
      .join(',')
    return `${nodeIdentity}|${set}`
  }

  read(key: string): SweepBreakdown | null {
    const entry = this.entries.get(key)
    if (entry === undefined) {
      return null
    }
    if (this.now() - entry.fetchedAt >= this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    return entry.breakdown
  }

  write(key: string, breakdown: SweepBreakdown): void {
    this.entries.set(key, {
      breakdown: {
        ...breakdown,
        spendableUtxos: [...breakdown.spendableUtxos],
      },
      fetchedAt: this.now(),
    })
  }

  /** Drops every entry; a node or profile switch must call this. */
  clear(): void {
    this.entries.clear()
  }
}

/** Default lifetime for a shared sweep. Deliberately seconds, not minutes. */
export const DEFAULT_SWEEP_TTL_MS = 10_000
