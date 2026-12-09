import type { HelmClient } from '../helm/client'
import { isHelmNodeRejectedError } from '../helm/errors'
import { toBytes, toHex } from '../helm/hex'
import { computeTransactionHash, signPayment, ZERO32_HEX } from '../helm/transaction'
import type {
  BroadcastOutcome,
  Hex32,
  NodeProfile,
  SignedTransaction,
  Transaction,
  TransactionPlan,
} from '../helm/types'
import {
  refetchAndVerifyPlan,
  type PreparedPayment,
  type RefetchPlanOptions,
} from './wallet'
import {
  isBlockingActivityStatus,
  type TrackedActivityRecord,
} from '../storage/activity'
import type { ActivityRecord, ActivityRepository } from '../storage/db'

export type PaymentSigner = (plan: TransactionPlan) => Promise<SignedTransaction>

export type BroadcastTransaction = (
  transaction: Transaction,
  expectedHash: Hex32,
  options?: { signal?: AbortSignal },
) => Promise<BroadcastOutcome>

/** Upper bound on one broadcast request; a stall becomes submission_unknown. */
export const BROADCAST_TIMEOUT_MS = 30_000

export type SubmissionOutcome = 'submitted' | 'rejected' | 'submission_unknown'

export type SubmissionWorkflowErrorCode =
  | 'DUPLICATE_SUBMISSION'
  | 'STORAGE_FAILURE'
  | 'SIGNING_FAILED'
  | 'INVALID_PLAN'
  | 'INVALID_SIGNED_TRANSACTION'
  | 'CROSS_TAB_LOCK_UNAVAILABLE'
  | 'ABORTED'

export interface SubmissionWorkflowErrorOptions {
  cause?: unknown
}

/** A typed, UI-safe submission failure. Never includes payload or key bytes. */
export class SubmissionWorkflowError extends Error {
  readonly code: SubmissionWorkflowErrorCode

  constructor(
    message: string,
    code: SubmissionWorkflowErrorCode,
    options?: SubmissionWorkflowErrorOptions,
  ) {
    super(message, options)
    this.name = 'SubmissionWorkflowError'
    this.code = code
  }
}

/**
 * The narrow Web Locks shape used by the workflow. `navigator.locks` satisfies
 * it and tests can inject a shared fake to simulate independent tabs.
 */
export interface WorkflowLockManager {
  request<T>(
    name: string,
    options: { mode: 'exclusive'; signal?: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T>
}

export interface SubmitPaymentOptions {
  activity: ActivityRepository
  broadcast: BroadcastTransaction
  /** `null` forces the in-process fallback mutex for tests only. */
  locks?: WorkflowLockManager | null
  now?: () => number
  createId?: () => string
  signal?: AbortSignal
  onSubmissionStarted?: (record: ActivityRecord) => void
  onSubmitted?: (record: ActivityRecord) => void
}

export interface SubmissionResult {
  record: ActivityRecord
  outcome: SubmissionOutcome
  transactionHash: Hex32
  persistenceWarning?: string | null
}

export interface RecoverSubmissionsOptions {
  activity: ActivityRepository
  locks?: WorkflowLockManager | null
  now?: () => number
}

const HEX_32 = /^[0-9a-f]{64}$/

function defaultCreateId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    return `activity-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
  }
  throw new SubmissionWorkflowError(
    'Secure activity ID generation is unavailable.',
    'INVALID_PLAN',
  )
}

export function submissionLockName(fingerprint: Hex32): string {
  return `helm-wallet:submission:${fingerprint}`
}

const fallbackTails = new Map<string, Promise<unknown>>()

function withFallbackMutex<T>(
  name: string,
  callback: () => Promise<T>,
): Promise<T> {
  const previous = fallbackTails.get(name) ?? Promise.resolve()
  const run = previous.then(callback, callback)
  const tail = run.then(
    () => undefined,
    () => undefined,
  )
  fallbackTails.set(name, tail)
  tail.then(() => {
    if (fallbackTails.get(name) === tail) {
      fallbackTails.delete(name)
    }
  })
  return run
}

function nativeLockManager(): WorkflowLockManager | null {
  if (typeof navigator === 'undefined' || navigator.locks === undefined) {
    return null
  }
  const locks = navigator.locks
  return {
    request<T>(
      name: string,
      options: { mode: 'exclusive' },
      callback: () => Promise<T>,
    ): Promise<T> {
      return locks.request(name, options, callback)
    },
  }
}

async function withFingerprintLock<T>(
  fingerprint: Hex32,
  locks: WorkflowLockManager | null | undefined,
  signal: AbortSignal | undefined,
  callback: () => Promise<T>,
): Promise<T> {
  if (signal?.aborted === true) {
    throw new SubmissionWorkflowError('The submission was cancelled.', 'ABORTED')
  }
  const name = submissionLockName(fingerprint)
  const manager = locks === null ? null : (locks ?? nativeLockManager())
  if (manager !== null) {
    return manager.request(name, { mode: 'exclusive', signal }, async () => {
      if (signal?.aborted === true) {
        throw new SubmissionWorkflowError('The submission was cancelled.', 'ABORTED')
      }
      return callback()
    })
  }
  if (locks === undefined) {
    throw new SubmissionWorkflowError(
      'Secure cross-tab locking is unavailable in this browser context.',
      'CROSS_TAB_LOCK_UNAVAILABLE',
    )
  }
  return withFallbackMutex(name, callback)
}

function toSubmissionRecord(
  plan: TransactionPlan,
  transactionHash: Hex32,
  id: string,
  timestamp: string,
): TrackedActivityRecord {
  return {
    id,
    planFingerprint: plan.fingerprint,
    transactionHash,
    accountId: plan.accountId,
    nodeProfileId: plan.nodeProfile.id,
    recipient: plan.recipient,
    ...(plan.recipientData !== undefined && plan.recipientData !== ZERO32_HEX
      ? { recipientData: plan.recipientData }
      : {}),
    amount: plan.amount.toString(),
    fee: plan.fee.toString(),
    status: 'submitting',
    confirmations: '0',
    createdAt: timestamp,
    updatedAt: timestamp,
    broadcastAccepted: false,
  }
}

async function signOnce(
  plan: TransactionPlan,
  sign: PaymentSigner,
): Promise<SignedTransaction> {
  try {
    return await sign(plan)
  } catch (error) {
    throw new SubmissionWorkflowError(
      'The payment could not be signed.',
      'SIGNING_FAILED',
      { cause: error },
    )
  }
}

/**
 * Performs exactly one signed broadcast for a plan. The `submitting` record is
 * committed under a fingerprint-scoped cross-tab lock before the request, and
 * the signed payload is only ever held in memory. Ambiguous failures become
 * `submission_unknown` and are never retried automatically.
 */
export async function submitPayment(
  plan: TransactionPlan,
  sign: PaymentSigner,
  options: SubmitPaymentOptions,
): Promise<SubmissionResult> {
  if (typeof plan.fingerprint !== 'string' || !HEX_32.test(plan.fingerprint)) {
    throw new SubmissionWorkflowError(
      'The payment plan does not carry a valid fingerprint.',
      'INVALID_PLAN',
    )
  }

  const now = options.now ?? Date.now
  const createId = options.createId ?? defaultCreateId

  return withFingerprintLock(plan.fingerprint, options.locks, options.signal, async () => {
    const existing = await options.activity.listByFingerprint(plan.fingerprint)
    if (existing.some((record) => isBlockingActivityStatus(record.status))) {
      throw new SubmissionWorkflowError(
        'A submission for this payment is already in progress or complete.',
        'DUPLICATE_SUBMISSION',
      )
    }

    const signed = await signOnce(plan, sign)
    if (typeof signed.hash !== 'string' || !HEX_32.test(signed.hash)) {
      throw new SubmissionWorkflowError(
        'The signer returned an invalid transaction hash.',
        'INVALID_SIGNED_TRANSACTION',
      )
    }
    if (toHex(computeTransactionHash(signed.payload)) !== signed.hash) {
      throw new SubmissionWorkflowError(
        'The signed transaction hash does not match its payload.',
        'INVALID_SIGNED_TRANSACTION',
      )
    }

    const createdAt = new Date(now()).toISOString()
    const record = toSubmissionRecord(plan, signed.hash, createId(), createdAt)
    try {
      await options.activity.createWithBalanceInvalidation(record, {
        reason: 'submission',
        now,
      })
    } catch (error) {
      throw new SubmissionWorkflowError(
        'The wallet could not save the payment record. Nothing was broadcast.',
        'STORAGE_FAILURE',
        { cause: error },
      )
    }
    options.onSubmissionStarted?.(record)

    let outcome: SubmissionOutcome
    let accepted = false
    let failure: { failureCode?: string; failureMessage?: string } = {}
    try {
      const signal =
        options.signal === undefined
          ? AbortSignal.timeout(BROADCAST_TIMEOUT_MS)
          : AbortSignal.any([
              options.signal,
              AbortSignal.timeout(BROADCAST_TIMEOUT_MS),
            ])
      const result = await options.broadcast(signed.payload, signed.hash, {
        signal,
      })
      if (result.hash === signed.hash) {
        outcome = 'submitted'
        accepted = true
      } else {
        outcome = 'submission_unknown'
      }
    } catch (error) {
      if (isHelmNodeRejectedError(error)) {
        outcome = 'rejected'
        failure = {
          failureCode: error.apiCode ?? 'node_rejected',
          failureMessage: error.message,
        }
      } else {
        outcome = 'submission_unknown'
      }
    }

    const finalRecord: TrackedActivityRecord = {
      ...record,
      status: outcome,
      ...failure,
      updatedAt: new Date(now()).toISOString(),
      broadcastAccepted: accepted,
    }
    try {
      await options.activity.putWithBalanceInvalidation(finalRecord, {
        reason: 'outcome',
        now,
      })
    } catch {
      const unknownRecord: TrackedActivityRecord = {
        ...finalRecord,
        status: 'submission_unknown',
        broadcastAccepted: false,
        updatedAt: new Date(now()).toISOString(),
      }
      options.onSubmitted?.(unknownRecord)
      return {
        record: unknownRecord,
        outcome: 'submission_unknown',
        transactionHash: signed.hash,
        persistenceWarning:
          'The submission outcome could not be saved. Do not retry; check Sent payments after reload.',
      }
    }
    options.onSubmitted?.(finalRecord)

    return {
      record: finalRecord,
      outcome,
      transactionHash: signed.hash,
      persistenceWarning: null,
    }
  })
}

/**
 * Startup recovery. Every abandoned `submitting` record becomes
 * `submission_unknown`; no signed payload exists to rebroadcast.
 */
export async function recoverAbandonedSubmissions(
  options: RecoverSubmissionsOptions,
): Promise<ActivityRecord[]> {
  const now = options.now ?? Date.now
  const records = await options.activity.list()
  const abandoned = records
    .filter((record) => record.status === 'submitting')
    .sort((left, right) => (left.createdAt < right.createdAt ? -1 : 1))

  const recovered: ActivityRecord[] = []
  for (const record of abandoned) {
    const next = await withFingerprintLock(
      record.planFingerprint,
      options.locks,
      undefined,
      async () => {
        const current = await options.activity.get(record.id)
        if (current === undefined || current.status !== 'submitting') {
          return null
        }
        const recoveredRecord: TrackedActivityRecord = {
          ...current,
          status: 'submission_unknown',
          updatedAt: new Date(now()).toISOString(),
          broadcastAccepted: false,
        }
        const committed =
          await options.activity.compareAndPutWithBalanceInvalidation(
            current,
            recoveredRecord,
            { reason: 'recovery', now },
          )
        return committed ? recoveredRecord : null
      },
    )
    if (next !== null) {
      recovered.push(next)
    }
  }
  return recovered
}

export interface VerifyAndSubmitOptions
  extends SubmitPaymentOptions,
    Omit<RefetchPlanOptions, 'currentProfile'> {
  currentProfile: NodeProfile
}

/** Refetches and verifies review, then submits the refreshed plan exactly once. */
export async function verifyAndSubmitPayment(
  prepared: PreparedPayment,
  sign: PaymentSigner,
  options: VerifyAndSubmitOptions,
): Promise<SubmissionResult> {
  const verified = await refetchAndVerifyPlan(prepared, options)
  return submitPayment(verified.plan, sign, options)
}

/** Stateful wrapper used by UI controllers and startup code. */
export class SubmissionWorkflow {
  private readonly options: SubmitPaymentOptions

  constructor(options: SubmitPaymentOptions) {
    this.options = options
  }

  submit(plan: TransactionPlan, sign: PaymentSigner): Promise<SubmissionResult> {
    return submitPayment(plan, sign, this.options)
  }

  recover(): Promise<ActivityRecord[]> {
    return recoverAbandonedSubmissions(this.options)
  }
}

/**
 * Builds a one-shot signer from a raw account secret. The byte array is zeroed
 * after the AW-004 signer finishes, and the second call is refused so a single
 * prepared payment cannot accidentally sign twice.
 */
export function createSecretKeySigner(secretKeyHex: string): PaymentSigner {
  const secretKey = toBytes(secretKeyHex, 32, 'secret key')
  let used = false
  return async (plan) => {
    if (used) {
      throw new SubmissionWorkflowError(
        'This signer has already been used.',
        'SIGNING_FAILED',
      )
    }
    used = true
    try {
      return await signPayment(plan, secretKey)
    } finally {
      secretKey.fill(0)
    }
  }
}

/** Convenience type for wiring `HelmClient.broadcastTransaction`. */
export type BroadcastClient = Pick<HelmClient, 'broadcastTransaction'>
