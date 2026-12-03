import 'fake-indexeddb/auto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { HelmTransportError } from '../../src/lib/helm/errors'
import type { ActivityRecord } from '../../src/lib/storage/db'
import {
  ActivityPoller,
  confirmationPollDelay,
  nextConfirmationPollDelay,
  refreshConfirmations,
  type ConfirmationClient,
  type VisibilityAdapter,
} from '../../src/lib/workflows/activity'
import {
  ACCOUNT,
  NODE_PROFILE,
  iso,
  openTestStorage,
  type TestStorage,
} from './fixtures'

const NOW = Date.parse('2026-12-01T12:00:00.000Z')
const RECIPIENT = 'cc'.repeat(32)
const FINGERPRINT = 'dd'.repeat(32)
const HASH = 'ee'.repeat(32)
const LATER = NOW + 1_000

type SeededRecord = ActivityRecord & { broadcastAccepted?: boolean }

const storages: TestStorage[] = []

async function storage(): Promise<TestStorage> {
  const opened = await openTestStorage('helm-activity-workflow')
  storages.push(opened)
  return opened
}

function record(overrides: Partial<SeededRecord> = {}): SeededRecord {
  return {
    id: 'activity-1',
    planFingerprint: FINGERPRINT,
    transactionHash: HASH,
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    recipient: RECIPIENT,
    amount: '100',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: iso(NOW - 60_000),
    updatedAt: iso(NOW - 60_000),
    ...overrides,
  }
}

function client(confirmations: bigint | Error): ConfirmationClient {
  return {
    getConfirmations: vi.fn(async () => {
      if (confirmations instanceof Error) {
        throw confirmations
      }
      return { confirmations }
    }),
  }
}

afterEach(async () => {
  for (const opened of storages.splice(0)) {
    await opened.close()
  }
})

describe('refreshConfirmations', () => {
  it('moves a submitted record to confirmed on a positive count', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record({ broadcastAccepted: true }))
    const fake = client(3n)

    const updates = await refreshConfirmations({
      activity: opened.repos.activity,
      client: fake,
      now: () => NOW,
    })

    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({
      previousStatus: 'submitted',
      status: 'confirmed',
      previousConfirmations: '0',
      confirmations: '3',
      changed: true,
      decreased: false,
      chainReorgWarning: false,
    })
    expect(fake.getConfirmations).toHaveBeenCalledWith(HASH)
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '3',
      updatedAt: iso(NOW),
      broadcastAccepted: true,
    })
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({ epoch: 1, reason: 'confirmation' })
  })

  it('moves an unknown submission to confirmed but remembers it was not accepted with 201', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ status: 'submission_unknown', broadcastAccepted: false }),
    )

    await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(1n),
      now: () => NOW,
    })

    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '1',
      broadcastAccepted: false,
    })
  })

  it('reverts a confirmed record to submitted when the prior broadcast received 201', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ status: 'confirmed', confirmations: '7', broadcastAccepted: true }),
    )

    const updates = await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(0n),
      now: () => LATER,
    })

    expect(updates[0]).toMatchObject({
      previousStatus: 'confirmed',
      status: 'submitted',
      confirmations: '0',
      changed: true,
    })
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'submitted',
      confirmations: '0',
    })
  })

  it('reverts a confirmed record to submission_unknown when 201 was never observed', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ status: 'confirmed', confirmations: '7', broadcastAccepted: false }),
    )

    await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(0n),
      now: () => LATER,
    })

    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'submission_unknown',
      confirmations: '0',
    })
  })

  it.each(['submitted', 'submission_unknown'] as const)(
    'leaves a zero-confirmation %s record unchanged',
    async (status) => {
      const opened = await storage()
      await opened.repos.activity.put(record({ status }))
      const put = vi.spyOn(opened.repos.activity, 'put')

      const updates = await refreshConfirmations({
        activity: opened.repos.activity,
        client: client(0n),
        now: () => NOW,
      })

      expect(updates[0]).toMatchObject({
        previousStatus: status,
        status,
        confirmations: '0',
        changed: false,
      })
      expect(put).not.toHaveBeenCalled()
    },
  )

  it('preserves the full unsigned 64-bit confirmation count as a string', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record())

    await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(18446744073709551615n),
      now: () => NOW,
    })

    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '18446744073709551615',
    })
  })

  it('keeps a decreased count visible and reports a chain-reorganization warning', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ status: 'confirmed', confirmations: '9', broadcastAccepted: true }),
    )

    const updates = await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(4n),
      now: () => NOW,
    })

    expect(updates[0]).toMatchObject({
      status: 'confirmed',
      previousConfirmations: '9',
      confirmations: '4',
      decreased: true,
      chainReorgWarning: true,
    })
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '4',
    })
    await expect(
      opened.repos.reconciliation.get(ACCOUNT.id, NODE_PROFILE.id),
    ).resolves.toMatchObject({ epoch: 1, reason: 'confirmation' })
  })

  it('never polls a terminal rejected record', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record({ status: 'rejected' }))
    const fake = client(1n)

    const updates = await refreshConfirmations({
      activity: opened.repos.activity,
      client: fake,
      now: () => NOW,
    })

    expect(updates).toEqual([])
    expect(fake.getConfirmations).not.toHaveBeenCalled()
  })

  it('keeps the last known state when a confirmation lookup fails', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ status: 'submitted', confirmations: '0' }),
    )
    const onUpdate = vi.fn()

    const updates = await refreshConfirmations({
      activity: opened.repos.activity,
      client: client(new HelmTransportError('node unreachable')),
      now: () => NOW,
      onUpdate,
    })

    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({
      previousStatus: 'submitted',
      status: 'submitted',
      confirmations: '0',
      changed: false,
    })
    expect(updates[0]?.error).toMatchObject({
      name: 'ActivityWorkflowError',
      code: 'CONFIRMATION_LOOKUP_FAILED',
    })
    expect(onUpdate).not.toHaveBeenCalled()
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'submitted',
      confirmations: '0',
    })
  })
})

describe('confirmation polling policy', () => {
  it('polls every 10 seconds, then every 60 seconds after five minutes', () => {
    const submitted = record({ createdAt: iso(NOW) })

    expect(confirmationPollDelay(submitted, NOW)).toBe(10_000)
    expect(confirmationPollDelay(submitted, NOW + 4 * 60_000)).toBe(10_000)
    expect(confirmationPollDelay(submitted, NOW + 5 * 60_000)).toBe(60_000)
    expect(confirmationPollDelay(submitted, NOW + 60 * 60_000)).toBe(60_000)
  })

  it('returns the shortest delay for pending records and null when nothing is pending', () => {
    expect(nextConfirmationPollDelay([], NOW)).toBeNull()
    expect(
      nextConfirmationPollDelay(
        [
          record({ id: 'old', createdAt: iso(NOW - 10 * 60_000) }),
          record({ id: 'new', createdAt: iso(NOW - 30_000) }),
        ],
        NOW,
      ),
    ).toBe(10_000)
    expect(
      nextConfirmationPollDelay(
        [record({ id: 'old', createdAt: iso(NOW - 10 * 60_000) })],
        NOW,
      ),
    ).toBe(60_000)
    expect(
      nextConfirmationPollDelay(
        [record({ id: 'rejected', status: 'rejected' })],
        NOW,
      ),
    ).toBeNull()
  })
})

describe('confirmation write safety', () => {
  it('does not resurrect a record deleted during the lookup', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record())
    let release: (() => void) | undefined
    const delayed: ConfirmationClient = {
      getConfirmations: vi.fn(
        () =>
          new Promise<{ confirmations: bigint }>((resolve) => {
            release = () => resolve({ confirmations: 1n })
          }),
      ),
    }

    const refresh = refreshConfirmations({
      activity: opened.repos.activity,
      client: delayed,
      now: () => NOW,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    await opened.repos.activity.clear()
    release?.()
    await refresh

    await expect(opened.repos.activity.list()).resolves.toEqual([])
  })

  it('does not overwrite a newer confirmation count from another tab', async () => {
    const opened = await storage()
    const initial = record()
    await opened.repos.activity.put(initial)
    let release: (() => void) | undefined
    const delayed: ConfirmationClient = {
      getConfirmations: vi.fn(
        () =>
          new Promise<{ confirmations: bigint }>((resolve) => {
            release = () => resolve({ confirmations: 1n })
          }),
      ),
    }

    const refresh = refreshConfirmations({
      activity: opened.repos.activity,
      client: delayed,
      now: () => NOW,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    await opened.repos.activity.put({
      ...initial,
      status: 'confirmed',
      confirmations: '5',
      updatedAt: iso(NOW),
    })
    release?.()
    await refresh

    await expect(
      opened.repos.activity.get(initial.id),
    ).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '5',
    })
  })
})

describe('per-record confirmation routing', () => {
  it('queries each record through its own node client', async () => {
    const opened = await storage()
    await opened.repos.activity.put(
      record({ id: 'node-a', nodeProfileId: 'profile-a' }),
    )
    await opened.repos.activity.put(
      record({
        id: 'node-b',
        nodeProfileId: 'profile-b',
        planFingerprint: '12'.repeat(32),
        transactionHash: '34'.repeat(32),
      }),
    )
    const clientA = client(1n)
    const clientB = client(2n)
    const fallback = client(9n)

    await refreshConfirmations({
      activity: opened.repos.activity,
      client: fallback,
      resolveClient: (entry) =>
        entry.nodeProfileId === 'profile-a' ? clientA : clientB,
      now: () => NOW,
    })

    expect(clientA.getConfirmations).toHaveBeenCalledTimes(1)
    expect(clientB.getConfirmations).toHaveBeenCalledTimes(1)
    expect(fallback.getConfirmations).not.toHaveBeenCalled()
  })
})

describe('ActivityPoller', () => {
  interface ScheduledTimer {
    callback: () => void
    delay: number
    cancelled: boolean
  }

  function createHarness(confirmations: bigint) {
    const timers: ScheduledTimer[] = []
    const scheduler = {
      setTimeout(callback: () => void, delay: number) {
        const timer: ScheduledTimer = { callback, delay, cancelled: false }
        timers.push(timer)
        return {
          cancel() {
            timer.cancelled = true
          },
        }
      },
    }
    let visible = true
    const listeners = new Set<() => void>()
    const visibility: VisibilityAdapter = {
      isVisible: () => visible,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
    const setVisible = (next: boolean) => {
      visible = next
      for (const listener of [...listeners]) {
        listener()
      }
    }
    const fake = client(confirmations)
    return { timers, scheduler, visibility, setVisible, fake }
  }

  it('performs no automatic work while the document is hidden', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record())
    const harness = createHarness(1n)
    harness.setVisible(false)
    const poller = new ActivityPoller({
      activity: opened.repos.activity,
      client: harness.fake,
      now: () => NOW,
      scheduler: harness.scheduler,
      visibility: harness.visibility,
    })

    poller.start()
    await poller.pollOnce()

    expect(harness.timers).toHaveLength(0)
    expect(harness.fake.getConfirmations).not.toHaveBeenCalled()
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'submitted',
    })
  })

  it('schedules fast polling while visible and stops scheduling when hidden', async () => {
    const opened = await storage()
    await opened.repos.activity.put(record())
    const harness = createHarness(1n)
    const poller = new ActivityPoller({
      activity: opened.repos.activity,
      client: harness.fake,
      now: () => NOW,
      scheduler: harness.scheduler,
      visibility: harness.visibility,
    })

    poller.start()
    expect(harness.timers).toHaveLength(1)
    expect(harness.timers[0]?.delay).toBe(10_000)

    await poller.pollOnce()
    expect(harness.fake.getConfirmations).toHaveBeenCalledTimes(1)
    await expect(opened.repos.activity.get('activity-1')).resolves.toMatchObject({
      status: 'confirmed',
      confirmations: '1',
    })

    harness.setVisible(false)
    expect(harness.timers[0]?.cancelled).toBe(true)
    const scheduledBeforeHide = harness.timers.length
    harness.setVisible(true)
    expect(harness.timers.length).toBeGreaterThan(scheduledBeforeHide)

    poller.stop()
    expect(harness.timers.at(-1)?.cancelled).toBe(true)
  })

  it('keeps a visible heartbeat and wakes for a newly submitted record', async () => {
    const opened = await storage()
    const harness = createHarness(1n)
    const poller = new ActivityPoller({
      activity: opened.repos.activity,
      client: harness.fake,
      now: () => NOW,
      scheduler: harness.scheduler,
      visibility: harness.visibility,
    })

    poller.start()
    harness.timers[0]?.callback()
    await vi.waitFor(() =>
      expect(harness.timers.at(-1)?.delay).toBe(60_000),
    )
    expect(harness.fake.getConfirmations).not.toHaveBeenCalled()

    await opened.repos.activity.put(record())
    poller.wake()
    expect(harness.timers.at(-1)?.delay).toBe(10_000)

    harness.timers.at(-1)?.callback()
    await vi.waitFor(() =>
      expect(harness.fake.getConfirmations).toHaveBeenCalledTimes(1),
    )
    poller.stop()
  })
})
