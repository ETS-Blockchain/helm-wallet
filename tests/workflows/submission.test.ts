import 'fake-indexeddb/auto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { toHex } from '../../src/lib/helm/hex'
import { computeTransactionHash } from '../../src/lib/helm/transaction'
import type { Transaction, TransactionPlan } from '../../src/lib/helm/types'
import {
  HelmNodeRejectedError,
  HelmSubmissionUnknownError,
} from '../../src/lib/helm/errors'
import type { ActivityRecord } from '../../src/lib/storage/db'
import {
  SubmissionWorkflow,
  SubmissionWorkflowError,
  recoverAbandonedSubmissions,
  submissionLockName,
  submitPayment,
  type BroadcastTransaction,
  type PaymentSigner,
} from '../../src/lib/workflows/submission'
import {
  ACCOUNT,
  NODE_PROFILE,
  ZERO_32,
  createFakeLockManager,
  iso,
  makeUtxo,
  openTestStorage,
  type TestStorage,
} from './fixtures'

const NOW = Date.parse('2026-12-01T12:00:00.000Z')
const RECIPIENT = 'cc'.repeat(32)
const PLAN_FINGERPRINT = 'dd'.repeat(32)

const PAYLOAD: Transaction = {
  inputs: [],
  outputs: [],
}
const TRANSACTION_HASH = toHex(computeTransactionHash(PAYLOAD))

const plan: TransactionPlan = {
  accountId: ACCOUNT.id,
  nodeProfile: NODE_PROFILE,
  recipient: RECIPIENT,
  amount: 100n,
  fee: 0n,
  selectedUtxos: [makeUtxo(150n)],
  outputs: [
    {
      version: 1,
      amount: 100n,
      data: ZERO_32,
      commitment: RECIPIENT,
    },
    {
      version: 1,
      amount: 50n,
      data: ZERO_32,
      commitment: ACCOUNT.address,
    },
  ],
  sighash: new Uint8Array(32),
  fingerprint: PLAN_FINGERPRINT,
}

const storages: TestStorage[] = []

async function storage(): Promise<TestStorage> {
  const opened = await openTestStorage('helm-submission-workflow')
  storages.push(opened)
  return opened
}

function signer(
  hash = TRANSACTION_HASH,
  overrides: Partial<PaymentSigner> = {},
): PaymentSigner & ReturnType<typeof vi.fn> {
  return Object.assign(
    vi.fn<PaymentSigner>(async () => ({ hash, payload: PAYLOAD })),
    overrides,
  )
}

function activityRecord(
  overrides: Partial<ActivityRecord> = {},
): ActivityRecord {
  return {
    id: 'activity-seed',
    planFingerprint: PLAN_FINGERPRINT,
    transactionHash: TRANSACTION_HASH,
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    recipient: RECIPIENT,
    amount: '100',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: iso(NOW - 5_000),
    updatedAt: iso(NOW - 5_000),
    ...overrides,
  }
}

afterEach(async () => {
  for (const opened of storages.splice(0)) {
    await opened.close()
  }
})

describe('submitPayment success', () => {
  it('persists the recipient data tag for a data-tagged address', async () => {
    const opened = await storage()
    const data = '01'.repeat(32)
    const tagged: TransactionPlan = {
      ...plan,
      recipientData: data,
      fingerprint: 'ee'.repeat(32),
    }

    const result = await submitPayment(tagged, signer(), {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false })),
      locks: createFakeLockManager(),
      createId: () => 'activity-tagged',
      now: () => NOW,
    })

    expect(result.record.recipientData).toBe(data)
    expect((await opened.repos.activity.get('activity-tagged'))?.recipientData).toBe(
      data,
    )
  })

  it('signs once, persists submitting before the single broadcast, and stores no payload', async () => {
    const opened = await storage()
    const sign = signer()
    let statusDuringBroadcast: string | undefined
    const broadcast = vi.fn(async () => {
      const records = await opened.repos.activity.list()
      statusDuringBroadcast = records[0]?.status
      return { hash: TRANSACTION_HASH, duplicate: false }
    })

    const result = await submitPayment(plan, sign, {
      activity: opened.repos.activity,
      broadcast,
      locks: createFakeLockManager(),
      createId: () => 'activity-1',
      now: () => NOW,
    })

    expect(sign).toHaveBeenCalledTimes(1)
    expect(sign).toHaveBeenCalledWith(plan)
    expect(broadcast).toHaveBeenCalledTimes(1)
    expect(broadcast).toHaveBeenCalledWith(
      PAYLOAD,
      TRANSACTION_HASH,
      expect.anything(),
    )
    expect(statusDuringBroadcast).toBe('submitting')
    expect(result.outcome).toBe('submitted')
    expect(result.record).toMatchObject({
      id: 'activity-1',
      planFingerprint: PLAN_FINGERPRINT,
      transactionHash: TRANSACTION_HASH,
      accountId: ACCOUNT.id,
      nodeProfileId: NODE_PROFILE.id,
      recipient: RECIPIENT,
      amount: '100',
      fee: '0',
      status: 'submitted',
      confirmations: '0',
      createdAt: iso(NOW),
      updatedAt: iso(NOW),
      broadcastAccepted: true,
    })

    const records = await opened.repos.activity.list()
    expect(records).toHaveLength(1)
    expect(records[0]).not.toHaveProperty('payload')
    expect(records[0]).not.toHaveProperty('signature')
    expect(records[0]).not.toHaveProperty('witness')
    expect(records[0]).not.toHaveProperty('sighash')
    const serialized = JSON.stringify(records)
    expect(serialized).not.toContain('payload')
    expect(serialized).not.toContain('signature')
    expect(serialized).not.toContain('witness')
    expect(serialized).not.toContain('sighash')
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({ epoch: 2, reason: 'outcome' })
  })

  it('notifies the start transition before broadcasting', async () => {
    const opened = await storage()
    const order: string[] = []
    await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => {
        order.push('broadcast')
        return { hash: TRANSACTION_HASH, duplicate: false }
      }),
      locks: createFakeLockManager(),
      createId: () => 'activity-1',
      now: () => NOW,
      onSubmissionStarted: () => order.push('started'),
    })

    expect(order).toEqual(['started', 'broadcast'])
  })

  it('uses the UUID factory for distinct activity ids', async () => {
    const opened = await storage()
    let nextId = 0
    const options = {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false })),
      locks: createFakeLockManager(),
      createId: () => `activity-${(nextId += 1)}`,
      now: () => NOW,
    }

    await submitPayment(plan, signer(), options)
    await submitPayment(
      { ...plan, fingerprint: 'ff'.repeat(32) },
      signer(),
      options,
    )

    const ids = (await opened.repos.activity.list()).map((record) => record.id)
    expect(ids).toEqual(['activity-1', 'activity-2'])
  })
})

describe('submitPayment failures', () => {
  it('treats a matching pending duplicate as submitted and accepted', async () => {
    const opened = await storage()
    const broadcast = vi.fn<BroadcastTransaction>(async () => ({
      hash: TRANSACTION_HASH,
      duplicate: true,
    }))

    const result = await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast,
      locks: createFakeLockManager(),
      createId: () => 'activity-duplicate',
      now: () => NOW,
    })

    expect(result.outcome).toBe('submitted')
    expect(result.record).toMatchObject({
      status: 'submitted',
      broadcastAccepted: true,
    })
  })

  it.each([
    ['conflict', 409],
    ['invalid_transaction', 422],
    ['node_requires_reindex', 503],
  ] as const)(
    'persists the %s rejection code and message',
    async (code, status) => {
      const opened = await storage()
      const broadcast = vi.fn<BroadcastTransaction>(async () => {
        throw new HelmNodeRejectedError(status, `rejected: ${code}`, {
          apiCode: code,
        })
      })

      const result = await submitPayment(plan, signer(), {
        activity: opened.repos.activity,
        broadcast,
        locks: createFakeLockManager(),
        createId: () => 'activity-rejected-code',
        now: () => NOW,
      })

      expect(result.outcome).toBe('rejected')
      expect(result.record).toMatchObject({
        status: 'rejected',
        failureCode: code,
        failureMessage: `rejected: ${code}`,
      })
    },
  )

  it('marks an upstream HTTP 400 rejection and permits a later explicit attempt', async () => {
    const opened = await storage()
    const broadcast = vi
      .fn<BroadcastTransaction>()
      .mockRejectedValueOnce(new HelmNodeRejectedError(400, 'rejected by node'))
      .mockResolvedValueOnce({ hash: TRANSACTION_HASH, duplicate: false })
    const sign = signer()
    const locks = createFakeLockManager()

    const rejected = await submitPayment(plan, sign, {
      activity: opened.repos.activity,
      broadcast,
      locks,
      createId: () => 'activity-rejected',
      now: () => NOW,
    })

    expect(rejected.outcome).toBe('rejected')
    expect(rejected.record).toMatchObject({
      status: 'rejected',
      confirmations: '0',
      broadcastAccepted: false,
      failureCode: 'node_rejected',
      failureMessage: 'rejected by node',
    })

    const retried = await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast,
      locks,
      createId: () => 'activity-retry',
      now: () => NOW + 1_000,
    })

    expect(retried.outcome).toBe('submitted')
    expect(broadcast).toHaveBeenCalledTimes(2)
    const records = await opened.repos.activity.list()
    expect(records.map((record) => record.id).sort()).toEqual([
      'activity-rejected',
      'activity-retry',
    ])
  })

  it.each([
    ['a timeout', new HelmSubmissionUnknownError('timeout')],
    ['a network failure', new TypeError('network down')],
    ['a non-400 HTTP failure', new HelmSubmissionUnknownError('HTTP 502')],
    ['a malformed success response', new HelmSubmissionUnknownError('malformed')],
    ['a mismatched hash', new HelmSubmissionUnknownError('hash mismatch')],
  ])(
    'records submission_unknown with one broadcast for %s',
    async (_label, error) => {
      const opened = await storage()
      const broadcast = vi.fn(async () => {
        throw error
      })
      const sign = signer()

      const result = await submitPayment(plan, sign, {
        activity: opened.repos.activity,
        broadcast,
        locks: createFakeLockManager(),
        createId: () => 'activity-unknown',
        now: () => NOW,
      })

      expect(result.outcome).toBe('submission_unknown')
      expect(result.record).toMatchObject({
        status: 'submission_unknown',
        confirmations: '0',
        broadcastAccepted: false,
      })
      expect(broadcast).toHaveBeenCalledTimes(1)
      expect(sign).toHaveBeenCalledTimes(1)
      await expect(opened.repos.activity.list()).resolves.toHaveLength(1)
    },
  )

  it('treats a returned hash that differs from the signed hash as unknown', async () => {
    const opened = await storage()
    const result = await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => ({ hash: '99'.repeat(32), duplicate: false })),
      locks: createFakeLockManager(),
      createId: () => 'activity-mismatch',
      now: () => NOW,
    })

    expect(result.outcome).toBe('submission_unknown')
    expect(result.record.status).toBe('submission_unknown')
  })

  it('does not broadcast when the crash happens before the submitting record commits', async () => {
    const opened = await storage()
    const broadcast = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
    const sign = signer()
    const create = vi
      .spyOn(opened.repos.activity, 'createWithBalanceInvalidation')
      .mockRejectedValueOnce(new Error('crash before persist'))

    await expect(
      submitPayment(plan, sign, {
        activity: opened.repos.activity,
        broadcast,
        locks: createFakeLockManager(),
        createId: () => 'activity-crash',
        now: () => NOW,
      }),
    ).rejects.toMatchObject({ code: 'STORAGE_FAILURE' })

    expect(sign).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect(broadcast).not.toHaveBeenCalled()
    await expect(opened.repos.activity.list()).resolves.toEqual([])
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toBeUndefined()
  })

  it('prevents duplicate same-fingerprint attempts across concurrent tabs', async () => {
    const opened = await storage()
    const locks = createFakeLockManager()
    const broadcast = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
    const options = {
      activity: opened.repos.activity,
      broadcast,
      locks,
      createId: () => 'activity-concurrent',
      now: () => NOW,
    }
    const first = new SubmissionWorkflow(options)
    const second = new SubmissionWorkflow(options)
    const firstSign = signer()
    const secondSign = signer()

    const results = await Promise.allSettled([
      first.submit(plan, firstSign),
      second.submit(plan, secondSign),
    ])

    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof submitPayment>>> =>
        result.status === 'fulfilled',
    )
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    )
    expect(fulfilled).toHaveLength(1)
    expect(fulfilled[0]?.value.outcome).toBe('submitted')
    expect(rejected).toHaveLength(1)
    expect(rejected[0]?.reason).toBeInstanceOf(SubmissionWorkflowError)
    expect((rejected[0]?.reason as SubmissionWorkflowError).code).toBe(
      'DUPLICATE_SUBMISSION',
    )
    expect(firstSign).toHaveBeenCalledTimes(1)
    expect(secondSign).not.toHaveBeenCalled()
    expect(broadcast).toHaveBeenCalledTimes(1)
    await expect(opened.repos.activity.list()).resolves.toHaveLength(1)
  })

  it('serializes concurrent attempts through the fallback mutex without Web Locks', async () => {
    const opened = await storage()
    const broadcast = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
    const sign = signer()

    const results = await Promise.allSettled([
      submitPayment(plan, sign, {
        activity: opened.repos.activity,
        broadcast,
        locks: null,
        createId: () => 'activity-fallback',
        now: () => NOW,
      }),
      submitPayment(plan, signer(), {
        activity: opened.repos.activity,
        broadcast,
        locks: null,
        createId: () => 'activity-fallback-2',
        now: () => NOW,
      }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    expect(broadcast).toHaveBeenCalledTimes(1)
    expect(sign).toHaveBeenCalledTimes(1)
  })

  it('returns unknown when the outcome cannot be persisted after broadcast', async () => {
    const opened = await storage()
    const broadcast = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
    vi.spyOn(
      opened.repos.activity,
      'putWithBalanceInvalidation',
    ).mockRejectedValueOnce(new Error('storage failed'))

    const result = await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast,
      locks: createFakeLockManager(),
      createId: () => 'activity-1',
      now: () => NOW,
    })

    expect(broadcast).toHaveBeenCalledTimes(1)
    expect(result.outcome).toBe('submission_unknown')
    expect(result.record.status).toBe('submission_unknown')
    expect(result.persistenceWarning).toMatch(/could not be saved/i)
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'submitting',
    })
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({ epoch: 1, reason: 'submission' })
  })

  it('deduplicates a reloaded attempt without signing or broadcasting again', async () => {
    const opened = await storage()
    await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false })),
      locks: createFakeLockManager(),
      createId: () => 'activity-reload',
      now: () => NOW,
    })

    const signAfterReload = signer()
    const broadcastAfterReload = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
    const reloaded = new SubmissionWorkflow({
      activity: opened.repos.activity,
      broadcast: broadcastAfterReload,
      locks: createFakeLockManager(),
      createId: () => 'activity-reload-2',
      now: () => NOW + 5_000,
    })

    await expect(reloaded.submit(plan, signAfterReload)).rejects.toMatchObject({
      code: 'DUPLICATE_SUBMISSION',
    })
    expect(signAfterReload).not.toHaveBeenCalled()
    expect(broadcastAfterReload).not.toHaveBeenCalled()
  })

  it.each(['submitting', 'submitted', 'confirmed', 'submission_unknown'] as const)(
    'blocks a new attempt while an existing %s record owns the fingerprint',
    async (status) => {
      const opened = await storage()
      await opened.repos.activity.put(activityRecord({ status }))
      const broadcast = vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false }))
      const sign = signer()

      await expect(
        submitPayment(plan, sign, {
          activity: opened.repos.activity,
          broadcast,
          locks: createFakeLockManager(),
          createId: () => 'activity-blocked',
          now: () => NOW,
        }),
      ).rejects.toMatchObject({ code: 'DUPLICATE_SUBMISSION' })
      expect(sign).not.toHaveBeenCalled()
      expect(broadcast).not.toHaveBeenCalled()
    },
  )

  it('uses a cross-tab lock name derived from the plan fingerprint', async () => {
    const opened = await storage()
    const locks = createFakeLockManager()

    await submitPayment(plan, signer(), {
      activity: opened.repos.activity,
      broadcast: vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false })),
      locks,
      createId: () => 'activity-lock',
      now: () => NOW,
    })

    expect(locks.names).toEqual([submissionLockName(PLAN_FINGERPRINT)])
    expect(locks.names[0]).toContain(PLAN_FINGERPRINT)
  })
})

describe('submission safety boundaries', () => {
  it('rejects an unavailable cross-tab lock instead of silently using tab-local state', async () => {
    const opened = await storage()

    await expect(
      submitPayment(plan, signer(), {
        activity: opened.repos.activity,
        broadcast: vi.fn(async () => ({ hash: TRANSACTION_HASH, duplicate: false })),
        createId: () => 'activity-no-lock',
      }),
    ).rejects.toMatchObject({ code: 'CROSS_TAB_LOCK_UNAVAILABLE' })
  })

  it('rejects a signed hash that does not match the payload before persisting', async () => {
    const opened = await storage()
    const broadcast = vi.fn(async () => ({ hash: '99'.repeat(32), duplicate: false }))

    await expect(
      submitPayment(plan, signer('99'.repeat(32)), {
        activity: opened.repos.activity,
        broadcast,
        locks: createFakeLockManager(),
        createId: () => 'activity-invalid-hash',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SIGNED_TRANSACTION' })
    expect(broadcast).not.toHaveBeenCalled()
    await expect(opened.repos.activity.list()).resolves.toEqual([])
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toBeUndefined()
  })
})

describe('recoverAbandonedSubmissions', () => {
  it('waits for a live submission lock and preserves the winning final status', async () => {
    const opened = await storage()
    const locks = createFakeLockManager()
    const stored = activityRecord({ status: 'submitting' })
    await opened.repos.activity.put(stored)

    let release: (() => void) | undefined
    const holding = locks.request(
      submissionLockName(stored.planFingerprint),
      { mode: 'exclusive' },
      () => new Promise<void>((resolve) => {
        release = resolve
      }),
    )
    const recovery = recoverAbandonedSubmissions({
      activity: opened.repos.activity,
      locks,
      now: () => NOW,
    })

    await Promise.resolve()
    await Promise.resolve()
    await opened.repos.activity.put({ ...stored, status: 'submitted' })
    release?.()
    await holding

    await expect(recovery).resolves.toEqual([])
    await expect(opened.repos.activity.get(stored.id)).resolves.toMatchObject({
      status: 'submitted',
    })
  })

  it('converts an abandoned submitting record to submission_unknown without broadcasting', async () => {
    const opened = await storage()
    await opened.repos.activity.put(activityRecord({ status: 'submitting' }))

    const recovered = await recoverAbandonedSubmissions({
      activity: opened.repos.activity,
      locks: createFakeLockManager(),
      now: () => NOW,
    })

    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({
      id: 'activity-seed',
      status: 'submission_unknown',
      confirmations: '0',
      updatedAt: iso(NOW),
    })
    await expect(opened.repos.activity.get('activity-seed')).resolves.toMatchObject({
      status: 'submission_unknown',
    })
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({ epoch: 1, reason: 'recovery' })
  })

  it('is idempotent and leaves every other status untouched', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      activityRecord({ id: 'submitting', status: 'submitting' }),
    )
    for (const status of ['submitted', 'confirmed', 'submission_unknown', 'rejected'] as const) {
      await opened.repos.activity.put(
        activityRecord({
          id: status,
          status,
          planFingerprint: status.repeat(1).padEnd(64, '0').slice(0, 64),
        }),
      )
    }

    const locks = createFakeLockManager()
    const first = await recoverAbandonedSubmissions({
      activity: opened.repos.activity,
      locks,
      now: () => NOW,
    })
    const second = await recoverAbandonedSubmissions({
      activity: opened.repos.activity,
      locks,
      now: () => NOW + 1_000,
    })

    expect(first.map((record) => record.id)).toEqual(['submitting'])
    expect(second).toEqual([])
    const records = await opened.repos.activity.list()
    expect(
      Object.fromEntries(records.map((record) => [record.id, record.status])),
    ).toMatchObject({
      submitting: 'submission_unknown',
      submitted: 'submitted',
      confirmed: 'confirmed',
      submission_unknown: 'submission_unknown',
      rejected: 'rejected',
    })
  })
})
