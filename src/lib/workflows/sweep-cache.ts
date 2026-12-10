import type { Hex32 } from '../helm/types'
import type { OutputEntry } from '../helm/types'

/**
 * A short-lived, in-memory holder for one account's Spendable outputs.
 *
 * Fee suggestion and payment review each need the same sweep moments apart. The
 * cache removes that duplicate network work inside a single send draft. It is
 * never persisted, never shared across drafts, and never consulted by the
 * pre-broadcast verification, which must always read the node afresh.
 */
export interface SweepCacheOptions {
  ttlMs: number
  now?: () => number
}

export interface SweepResult {
  utxos: OutputEntry[]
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

  /** Stable key for a set of owned addresses; order is preserved. */
  static keyFor(
    addresses: readonly { address: Hex32; data: Hex32 }[],
  ): string {
    return addresses.map((address) => `${address.address}:${address.data}`).join(',')
  }

  read(key: string): OutputEntry[] | null {
    const entry = this.entries.get(key)
    if (entry === undefined) {
      return null
    }
    if (this.now() - entry.fetchedAt >= this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    return entry.utxos
  }

  write(key: string, utxos: readonly OutputEntry[]): void {
    this.entries.set(key, { utxos: [...utxos], fetchedAt: this.now() })
  }

  /** Drops every entry; a node or profile switch must call this. */
  clear(): void {
    this.entries.clear()
  }
}

/** Default lifetime for a shared sweep. Deliberately seconds, not minutes. */
export const DEFAULT_SWEEP_TTL_MS = 10_000
