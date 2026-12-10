import { HelmClient } from './client'
import type { HelmClientOptions } from './client'

/**
 * A tiny read-through cache + in-flight deduplicator for idempotent node reads.
 *
 * Coalescing matters because several views mount at once and each asks the same
 * node the same question. Only GET reads are admitted: a broadcast must never be
 * shared, and callers keep their own AbortSignal semantics.
 */
export interface CoalescedReadOptions {
  /** Cache lifetime for a resolved read. Zero disables caching but keeps coalescing. */
  ttlMs: number
  now?: () => number
}

interface CacheEntry {
  value: unknown
  storedAt: number
}

export class CoalescingReader {
  private readonly ttlMs: number
  private readonly now: () => number
  private readonly cache = new Map<string, CacheEntry>()
  private readonly inFlight = new Map<string, Promise<unknown>>()
  private readonly generations = new Map<string, number>()

  constructor(options: CoalescedReadOptions) {
    this.ttlMs = options.ttlMs
    this.now = options.now ?? Date.now
  }

  /** Reads through the cache, joining an identical in-flight read when present. */
  async read<T>(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.cache.get(key)
    if (cached !== undefined && this.now() - cached.storedAt < this.ttlMs) {
      return cached.value as T
    }

    const existing = this.inFlight.get(key)
    if (existing !== undefined) {
      return existing as Promise<T>
    }

    const generation = this.generations.get(key) ?? 0
    const pending = load()
      .then((value) => {
        // A clear() during the read means the answer belongs to a dead node or
        // profile; return it to this caller but never cache it.
        if ((this.generations.get(key) ?? 0) === generation) {
          this.cache.set(key, { value, storedAt: this.now() })
        }
        return value
      })
      .finally(() => {
        if (this.inFlight.get(key) === pending) {
          this.inFlight.delete(key)
        }
      })

    this.inFlight.set(key, pending)
    return pending
  }

  /** Drops every cached value and prevents in-flight results from being cached. */
  clear(): void {
    this.cache.clear()
    const keys = new Set([...this.generations.keys(), ...this.inFlight.keys()])
    for (const key of keys) {
      this.generations.set(key, (this.generations.get(key) ?? 0) + 1)
    }
  }

  /** Test and diagnostics hook. */
  get size(): number {
    return this.cache.size
  }
}

/** Idempotent reads that are safe to share; broadcasts are deliberately absent. */
export interface SharedHelmClient {
  getInfo: HelmClient['getInfo']
  getMempool: HelmClient['getMempool']
  getFeeEstimate: HelmClient['getFeeEstimate']
  /** Never cached: the caller always gets its own request. */
  broadcast: HelmClient['broadcastTransaction']
}

export interface SharedHelmClientHandle extends SharedHelmClient {
  /** Drops cached reads, for a node or profile switch. */
  clear: () => void
  /** Number of cached reads; diagnostics only. */
  readonly size: number
}

const SHARED_READ_TTL_MS = 5_000

export interface SharedHelmClientOptions extends HelmClientOptions {
  ttlMs?: number
  now?: () => number
}

/**
 * Wraps one `HelmClient` with a short read cache. Fee and info reads move slowly
 * enough that a five second window removes duplicate work on mount, focus, and
 * poll without letting a plan be built on a stale node view.
 */
export function createSharedHelmClient(
  options: SharedHelmClientOptions,
): SharedHelmClientHandle {
  const client = new HelmClient(options)
  const reader = new CoalescingReader({
    ttlMs: options.ttlMs ?? SHARED_READ_TTL_MS,
    ...(options.now === undefined ? {} : { now: options.now }),
  })

  const shared: SharedHelmClient = {
    getInfo: (requestOptions) =>
      reader.read(`info:${requestOptions?.nodeUrl ?? ''}`, () =>
        client.getInfo(requestOptions),
      ),
    getMempool: (requestOptions) =>
      reader.read(`mempool:${requestOptions?.nodeUrl ?? ''}`, () =>
        client.getMempool(requestOptions),
      ),
    getFeeEstimate: (vsize, requestOptions) =>
      reader.read(`fees:${vsize?.toString() ?? ''}:${requestOptions?.nodeUrl ?? ''}`, () =>
        client.getFeeEstimate(vsize, requestOptions),
      ),
    // Deliberately unwrapped: a broadcast must never be shared or reused.
    broadcast: (
      ...args: Parameters<HelmClient['broadcastTransaction']>
    ): ReturnType<HelmClient['broadcastTransaction']> =>
      client.broadcastTransaction(...args),
  }

  return {
    ...shared,
    clear: (): void => {
      reader.clear()
    },
    // Getter, not a snapshot: `size` must reflect the cache as it grows.
    get size(): number {
      return reader.size
    },
  }
}
