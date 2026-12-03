import type { ActivityStatus } from '../../lib/storage/db'

export const STATUS_TEXT: Record<ActivityStatus, string> = {
  submitting: 'Pending',
  submitted: 'Pending',
  confirmed: 'Confirmed',
  submission_unknown: 'Outcome unknown',
  rejected: 'Rejected',
}

export const STATUS_CLASS: Record<ActivityStatus, string> = {
  submitting: 'text-warning',
  submitted: 'text-warning',
  confirmed: 'text-muted',
  submission_unknown: 'text-warning',
  rejected: 'text-danger',
}

export function isPending(status: ActivityStatus): boolean {
  return status === 'submitting' || status === 'submitted'
}
