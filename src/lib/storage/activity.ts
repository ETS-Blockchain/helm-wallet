import type { ActivityRecord, ActivityStatus } from './db'

/**
 * A persisted activity record may carry one internal workflow flag beyond the
 * public ch. 5.3 shape. It records whether the original broadcast received the
 * HTTP 201 acceptance that makes a later zero-confirmation regression revert to
 * `submitted` instead of `submission_unknown`.
 */
export type TrackedActivityRecord = ActivityRecord & {
  broadcastAccepted?: boolean
}

export const BLOCKING_ACTIVITY_STATUSES = [
  'submitting',
  'submitted',
  'confirmed',
  'orphaned',
  'submission_unknown',
] as const satisfies readonly ActivityStatus[]

export const TRACKABLE_CONFIRMATION_STATUSES = [
  'submitted',
  'confirmed',
  'orphaned',
  'submission_unknown',
] as const satisfies readonly ActivityStatus[]

export const TERMINAL_ACTIVITY_STATUSES = ['rejected'] as const satisfies readonly ActivityStatus[]

export function isBlockingActivityStatus(
  status: ActivityStatus,
): boolean {
  return (BLOCKING_ACTIVITY_STATUSES as readonly ActivityStatus[]).includes(status)
}

/** Confirmation polling is only meaningful once a broadcast was attempted. */
export function isTrackableConfirmationStatus(
  status: ActivityStatus,
): boolean {
  return (TRACKABLE_CONFIRMATION_STATUSES as readonly ActivityStatus[]).includes(
    status,
  )
}

export function isTerminalActivityStatus(status: ActivityStatus): boolean {
  return (TERMINAL_ACTIVITY_STATUSES as readonly ActivityStatus[]).includes(status)
}

export function hasBroadcastAcceptance(record: ActivityRecord): boolean {
  return (record as TrackedActivityRecord).broadcastAccepted === true
}
