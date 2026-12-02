import { useEffect, useState } from 'react'

import { useApp } from '../../app/appContext'
import { Badge, Button, Card, InlineNotice } from '../../app/ui'
import type { ActivityRecord, ActivityStatus } from '../../lib/storage/db'

const STATUS_LABEL: Record<ActivityStatus, string> = {
  submitting: 'Submitting',
  submitted: 'Submitted',
  confirmed: 'Confirmed',
  submission_unknown: 'Outcome unknown',
  rejected: 'Rejected',
}

const STATUS_TONE: Record<
  ActivityStatus,
  'neutral' | 'accent' | 'success' | 'warning' | 'danger'
> = {
  submitting: 'neutral',
  submitted: 'accent',
  confirmed: 'success',
  submission_unknown: 'warning',
  rejected: 'danger',
}

function confirmationText(record: ActivityRecord): string {
  if (record.confirmations === '0') {
    return 'No confirmations reported'
  }
  return `${record.confirmations} reported ${
    record.confirmations === '1' ? 'confirmation' : 'confirmations'
  }`
}

export function ActivityView() {
  const {
    services,
    activityVersion,
    activityError,
    recoveredActivityCount,
    reorgWarningIds,
    profiles,
    online,
    pollActivityNow,
  } = useApp()
  const [records, setRecords] = useState<ActivityRecord[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (services === null) {
      return
    }
    void (async () => {
      try {
        const list = await services.repos.activity.list()
        if (!cancelled) {
          setRecords(
            [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          )
          setLoadError(null)
        }
      } catch {
        if (!cancelled) {
          setLoadError('Local activity could not be read from this browser.')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activityVersion, services])

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Local activity</h2>
          <p className="mt-1 text-sm text-muted">
            Payments submitted from this browser profile. Helm exposes current
            UTXOs, not complete transaction history, so incoming payments made
            elsewhere are not reconstructed here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            {records.length} local{' '}
            {records.length === 1 ? 'record' : 'records'}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              void pollActivityNow()
            }}
            disabled={!online}
          >
            Refresh confirmations
          </Button>
        </div>
      </div>

      {recoveredActivityCount > 0 ? (
        <InlineNotice tone="warning" className="mt-4">
          {recoveredActivityCount}{' '}
          {recoveredActivityCount === 1
            ? 'interrupted submission was'
            : 'interrupted submissions were'}{' '}
          marked outcome unknown at startup. The signed payload was not
          rebroadcast.
        </InlineNotice>
      ) : null}

      {!online ? (
        <InlineNotice tone="warning" className="mt-4">
          This browser is offline. Confirmation polling is paused until the
          connection returns.
        </InlineNotice>
      ) : null}

      {activityError === null ? null : (
        <InlineNotice tone="warning" className="mt-4">
          {activityError}
        </InlineNotice>
      )}

      {loadError === null ? null : (
        <InlineNotice tone="danger" className="mt-4">
          {loadError}
        </InlineNotice>
      )}

      {records.length === 0 ? (
        <InlineNotice tone="info" className="mt-4">
          No payments have been submitted from this browser profile.
        </InlineNotice>
      ) : (
        <>
          <p role="status" className="sr-only">
            Local activity updated. {records.length} records,{' '}
            {records.filter((record) => record.status === 'confirmed').length}{' '}
            confirmed.
          </p>
          <ul className="mt-4 grid gap-3">
          {records.map((record) => {
            const profile = profiles.find(
              (item) => item.id === record.nodeProfileId,
            )
            const reorgWarning = reorgWarningIds.includes(record.id)
            return (
              <li
                key={record.id}
                className="rounded-xl border border-line bg-surface-muted/40 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold tabular">
                      {record.amount} units
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      To{' '}
                      <span className="break-all font-mono">
                        {record.recipient}
                      </span>
                    </p>
                  </div>
                  <Badge tone={STATUS_TONE[record.status]}>
                    {STATUS_LABEL[record.status]}
                  </Badge>
                </div>

                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Confirmations</dt>
                    <dd className="tabular">{confirmationText(record)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Fee</dt>
                    <dd className="tabular">{record.fee} units</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Node profile</dt>
                    <dd>
                      {profile === undefined
                        ? `Unavailable (${record.nodeProfileId})`
                        : `${profile.name} · ${profile.networkLabel}`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Created</dt>
                    <dd>
                      <time dateTime={record.createdAt}>{record.createdAt}</time>
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted">Transaction hash</dt>
                    <dd className="break-all font-mono">
                      {record.transactionHash}
                    </dd>
                  </div>
                </dl>

                {record.status === 'submission_unknown' ? (
                  <InlineNotice tone="warning" className="mt-3">
                    The node did not confirm acceptance with a matching hash. Do
                    not retry the signed payload. This wallet never rebroadcasts
                    it automatically.
                  </InlineNotice>
                ) : null}

                {record.status === 'rejected' ? (
                  <InlineNotice tone="danger" className="mt-3">
                    The node definitively rejected this transaction. Prepare a
                    new payment explicitly to try again.
                  </InlineNotice>
                ) : null}

                {reorgWarning ? (
                  <InlineNotice tone="warning" className="mt-3">
                    The reported confirmation count decreased. The node may have
                    reorganized; the wallet does not assert that a reorganization
                    occurred.
                  </InlineNotice>
                ) : null}
              </li>
            )
          })}
        </ul>
        </>
      )}
    </Card>
  )
}
