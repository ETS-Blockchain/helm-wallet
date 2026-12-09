import { MAX_U64 } from '../helm/hex'
import {
  isNodeRequiresReindex,
  isNodeUnavailable,
  isRateLimited,
} from '../helm/errors'
import type { Hex32, TransactionStatus } from '../helm/types'
import {
  isTrackableConfirmationStatus,
  type TrackedActivityRecord,
} from '../storage/activity'
import type {
  ActivityRecord,
  ActivityRepository,
  ActivityStatus,
} from '../storage/db'

export const CONFIRMATION_POLL_FAST_MS = 10_000
export const CONFIRMATION_POLL_SLOW_MS = 60_000
export const CONFIRMATION_FAST_WINDOW_MS = 5 * 60_000

export interface ConfirmationClient {
  getTransactionStatus(
    hash: Hex32,
    options?: { signal?: AbortSignal },
  ): Promise<TransactionStatus>
}

export type ActivityWorkflowErrorCode = 'CONFIRMATION_LOOKUP_FAILED'

export interface ActivityWorkflowErrorOptions {
  cause?: unknown
}

/** A typed, UI-safe confirmation lookup failure. */
export class ActivityWorkflowError extends Error {
  readonly code: ActivityWorkflowErrorCode

  constructor(
    message: string,
    code: ActivityWorkflowErrorCode,
    options?: ActivityWorkflowErrorOptions,
  ) {
    super(message, options)
    this.name = 'ActivityWorkflowError'
    this.code = code
  }
}

export interface RefreshConfirmationsOptions {
  activity: ActivityRepository
  client: ConfirmationClient
  resolveClient?: (record: ActivityRecord) => ConfirmationClient
  now?: () => number
  signal?: AbortSignal
  onUpdate?: (update: ConfirmationUpdate) => void
  onQuarantine?: (record: ActivityRecord) => void
}

export interface RefreshConfirmationsResult {
  updates: ConfirmationUpdate[]
  /** Shortest node-provided retry hint, in milliseconds, when rate limited. */
  retryAfterMs: number | null
  /** True when a status read required a reindex; polling must stop. */
  quarantined: boolean
}

export interface ConfirmationUpdate {
  id: string
  previousStatus: ActivityStatus
  status: ActivityStatus
  previousConfirmations: string
  confirmations: string
  changed: boolean
  decreased: boolean
  chainReorgWarning: boolean
  record: ActivityRecord
  error?: ActivityWorkflowError
}

const DECIMAL_U64 = /^(0|[1-9][0-9]*)$/

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}

function normalizeCount(value: unknown): bigint {
  let parsed: bigint
  if (typeof value === 'bigint') {
    parsed = value
  } else if (typeof value === 'string' && DECIMAL_U64.test(value)) {
    parsed = BigInt(value)
  } else {
    throw new ActivityWorkflowError(
      'The node returned an invalid confirmation count.',
      'CONFIRMATION_LOOKUP_FAILED',
    )
  }
  if (parsed < 0n || parsed > MAX_U64) {
    throw new ActivityWorkflowError(
      'The node returned an invalid confirmation count.',
      'CONFIRMATION_LOOKUP_FAILED',
    )
  }
  return parsed
}

function storedCount(value: string): bigint {
  if (!DECIMAL_U64.test(value)) {
    return 0n
  }
  const parsed = BigInt(value)
  return parsed > MAX_U64 ? 0n : parsed
}

/**
 * Applies one canonical status read to each trackable record:
 * - confirmed: confirmed with the canonical count
 * - pending: submitted with zero confirmations
 * - orphaned: orphaned with zero confirmations and a reorg warning
 * - unknown: keep the accepted status; never regress history
 */
export async function refreshConfirmations(
  options: RefreshConfirmationsOptions,
): Promise<RefreshConfirmationsResult> {
  const now = options.now ?? Date.now
  const records = await options.activity.list()
  const updates: ConfirmationUpdate[] = []
  let retryAfterMs: number | null = null
  let quarantined = false

  const noteRetryHint = (error: unknown): void => {
    if (!isRateLimited(error)) {
      return
    }
    const hint = error.retryAfterSeconds * 1000
    if (retryAfterMs === null || hint < retryAfterMs) {
      retryAfterMs = hint
    }
  }

  for (const initialRecord of records) {
    if (!isTrackableConfirmationStatus(initialRecord.status)) {
      continue
    }
    if (isAborted(options.signal)) {
      break
    }

    const current = await options.activity.get(initialRecord.id)
    if (current === undefined || !isTrackableConfirmationStatus(current.status)) {
      continue
    }
    const record = current
    const client = options.resolveClient?.(record) ?? options.client
    const previousConfirmations = record.confirmations
    let response: TransactionStatus
    try {
      response =
        options.signal === undefined
          ? await client.getTransactionStatus(record.transactionHash)
          : await client.getTransactionStatus(record.transactionHash, {
              signal: options.signal,
            })
    } catch (error) {
      if (isNodeRequiresReindex(error)) {
        quarantined = true
        options.onQuarantine?.(record)
        break
      }
      if (isRateLimited(error)) {
        noteRetryHint(error)
      } else if (isNodeUnavailable(error)) {
        retryAfterMs = retryAfterMs ?? CONFIRMATION_POLL_SLOW_MS
      }
      updates.push({
        id: record.id,
        previousStatus: record.status,
        status: record.status,
        previousConfirmations,
        confirmations: previousConfirmations,
        changed: false,
        decreased: false,
        chainReorgWarning: false,
        record,
        error: new ActivityWorkflowError(
          'The confirmation count could not be refreshed.',
          'CONFIRMATION_LOOKUP_FAILED',
          { cause: error },
        ),
      })
      continue
    }

    let count: bigint
    try {
      count = normalizeCount(response.confirmations)
    } catch (error) {
      updates.push({
        id: record.id,
        previousStatus: record.status,
        status: record.status,
        previousConfirmations,
        confirmations: previousConfirmations,
        changed: false,
        decreased: false,
        chainReorgWarning: false,
        record,
        error:
          error instanceof ActivityWorkflowError
            ? error
            : new ActivityWorkflowError(
                'The confirmation count could not be refreshed.',
                'CONFIRMATION_LOOKUP_FAILED',
                { cause: error },
              ),
      })
      continue
    }

    const previousCount = storedCount(previousConfirmations)
    let confirmations = count.toString()
    let status: ActivityStatus = record.status

    switch (response.status) {
      case 'confirmed':
        status = 'confirmed'
        break
      case 'pending':
        status = 'submitted'
        confirmations = '0'
        break
      case 'orphaned':
        status = 'orphaned'
        confirmations = '0'
        break
      case 'unknown':
        // A transient miss never rewrites an accepted payment.
        confirmations = previousConfirmations
        break
    }

    const nextCount = BigInt(confirmations)
    const decreased =
      response.status === 'orphaned' ||
      (response.status === 'confirmed' && previousCount > nextCount)
    const changed =
      status !== record.status || confirmations !== previousConfirmations
    let nextRecord: TrackedActivityRecord = record
    if (changed) {
      if (isAborted(options.signal)) {
        break
      }
      nextRecord = {
        ...record,
        status,
        confirmations,
        updatedAt: new Date(now()).toISOString(),
      }
      const committed =
        await options.activity.compareAndPutWithBalanceInvalidation(
          record,
          nextRecord,
          { reason: 'confirmation', now },
        )
      if (!committed) {
        continue
      }
    }

    const update: ConfirmationUpdate = {
      id: record.id,
      previousStatus: record.status,
      status,
      previousConfirmations,
      confirmations,
      changed,
      decreased,
      chainReorgWarning:
        decreased ||
        (response.status === 'orphaned' && record.status !== 'orphaned'),
      record: nextRecord,
    }
    updates.push(update)
    if (changed) {
      options.onUpdate?.(update)
    }
  }

  return { updates, retryAfterMs, quarantined }
}

/** 10 seconds until five minutes after submission, then once per minute. */
export function confirmationPollDelay(
  record: Pick<ActivityRecord, 'createdAt'>,
  now: number = Date.now(),
): number {
  const createdAt = Date.parse(record.createdAt)
  const age = Number.isFinite(createdAt) ? Math.max(0, now - createdAt) : 0
  return age >= CONFIRMATION_FAST_WINDOW_MS
    ? CONFIRMATION_POLL_SLOW_MS
    : CONFIRMATION_POLL_FAST_MS
}

/** Shortest delay across records still awaiting confirmation, or null. */
export function nextConfirmationPollDelay(
  records: readonly ActivityRecord[],
  now: number = Date.now(),
): number | null {
  let shortest: number | null = null
  for (const record of records) {
    if (!isTrackableConfirmationStatus(record.status)) {
      continue
    }
    const delay = confirmationPollDelay(record, now)
    if (shortest === null || delay < shortest) {
      shortest = delay
    }
  }
  return shortest
}

export interface PollTimer {
  cancel(): void
}

export interface PollScheduler {
  setTimeout(callback: () => void, delayMs: number): PollTimer
}

export interface VisibilityAdapter {
  isVisible(): boolean
  subscribe(listener: () => void): () => void
}

export interface ActivityPollerOptions {
  activity: ActivityRepository
  client: ConfirmationClient
  resolveClient?: (record: ActivityRecord) => ConfirmationClient
  now?: () => number
  scheduler?: PollScheduler
  visibility?: VisibilityAdapter
  onUpdate?: (update: ConfirmationUpdate) => void
  onError?: (error: unknown) => void
  onQuarantine?: (record: ActivityRecord) => void
}

function defaultScheduler(): PollScheduler {
  return {
    setTimeout(callback, delayMs) {
      const handle = setTimeout(callback, delayMs)
      return {
        cancel() {
          clearTimeout(handle)
        },
      }
    },
  }
}

function defaultVisibility(): VisibilityAdapter {
  if (typeof document === 'undefined') {
    return {
      isVisible: () => false,
      subscribe: () => () => undefined,
    }
  }
  return {
    isVisible: () => document.visibilityState === 'visible',
    subscribe(listener) {
      document.addEventListener('visibilitychange', listener)
      return () => document.removeEventListener('visibilitychange', listener)
    },
  }
}

/**
 * Polls confirmations only while the document is visible. Hiding the document
 * cancels the timer and prevents any in-flight scheduling; no background work
 * is started by a hidden or closed tab.
 */
export class ActivityPoller {
  private readonly activity: ActivityRepository
  private readonly client: ConfirmationClient
  private readonly now: () => number
  private readonly scheduler: PollScheduler
  private readonly visibility: VisibilityAdapter
  private readonly resolveClient?: (record: ActivityRecord) => ConfirmationClient
  private readonly onUpdate?: (update: ConfirmationUpdate) => void
  private readonly onError?: (error: unknown) => void
  private readonly onQuarantine?: (record: ActivityRecord) => void
  private timer: PollTimer | null = null
  private unsubscribe: (() => void) | null = null
  private inFlight: AbortController | null = null
  private running = false
  private ticking = false

  constructor(options: ActivityPollerOptions) {
    this.activity = options.activity
    this.client = options.client
    this.now = options.now ?? Date.now
    this.scheduler = options.scheduler ?? defaultScheduler()
    this.visibility = options.visibility ?? defaultVisibility()
    this.resolveClient = options.resolveClient
    this.onUpdate = options.onUpdate
    this.onError = options.onError
    this.onQuarantine = options.onQuarantine
  }

  get isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) {
      return
    }
    this.running = true
    this.unsubscribe = this.visibility.subscribe(this.handleVisibility)
    this.handleVisibility()
  }

  stop(): void {
    this.running = false
    this.cancelTimer()
    this.inFlight?.abort()
    this.inFlight = null
    this.unsubscribe?.()
    this.unsubscribe = null
  }

  /** Requests an immediate fast poll after a new submission is persisted. */
  wake(): void {
    if (this.running && this.visibility.isVisible()) {
      this.schedule(CONFIRMATION_POLL_FAST_MS)
    }
  }

  async pollOnce(): Promise<RefreshConfirmationsResult> {
    if (!this.visibility.isVisible()) {
      return { updates: [], retryAfterMs: null, quarantined: false }
    }
    const controller = new AbortController()
    this.inFlight?.abort()
    this.inFlight = controller
    try {
      return await refreshConfirmations({
        activity: this.activity,
        client: this.client,
        resolveClient: this.resolveClient,
        now: this.now,
        signal: controller.signal,
        onUpdate: this.onUpdate,
        onQuarantine: this.onQuarantine,
      })
    } finally {
      if (this.inFlight === controller) {
        this.inFlight = null
      }
    }
  }

  private readonly handleVisibility = (): void => {
    if (!this.running) {
      return
    }
    if (!this.visibility.isVisible()) {
      this.cancelTimer()
      this.inFlight?.abort()
      this.inFlight = null
      return
    }
    this.schedule(CONFIRMATION_POLL_FAST_MS)
  }

  private schedule(delayMs: number): void {
    this.cancelTimer()
    if (!this.running || !this.visibility.isVisible()) {
      return
    }
    this.timer = this.scheduler.setTimeout(() => {
      this.timer = null
      void this.tick()
    }, delayMs)
  }

  private async tick(): Promise<void> {
    if (!this.running || !this.visibility.isVisible() || this.ticking) {
      return
    }
    this.ticking = true
    try {
      const result = await this.pollOnce()
      if (!this.running || !this.visibility.isVisible()) {
        return
      }
      if (result.quarantined) {
        // Stop polling; the quarantine banner and manual reindex take over.
        return
      }
      const records = await this.activity.list()
      const next =
        result.retryAfterMs ?? nextConfirmationPollDelay(records, this.now())
      this.schedule(next ?? CONFIRMATION_POLL_SLOW_MS)
    } catch (error) {
      this.onError?.(error)
      if (this.running && this.visibility.isVisible()) {
        this.schedule(CONFIRMATION_POLL_SLOW_MS)
      }
    } finally {
      this.ticking = false
    }
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      this.timer.cancel()
      this.timer = null
    }
  }
}
