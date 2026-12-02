import { useEffect, useState } from 'react'

import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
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
    <Card padding="none">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
              <Icon name="activity" size={17} />
            </span>
            <h2 className="text-lg font-semibold tracking-[-0.01em]">
              Local activity
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted">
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
            <Icon name="refresh" size={15} />
            Refresh confirmations
          </Button>
        </div>
      </div>

      {recoveredActivityCount > 0 ||
      !online ||
      activityError !== null ||
      loadError !== null ? (
        <div className="grid gap-2 px-5 pb-5">
          {recoveredActivityCount > 0 ? (
            <InlineNotice tone="warning">
              {recoveredActivityCount}{' '}
              {recoveredActivityCount === 1
                ? 'interrupted submission was'
                : 'interrupted submissions were'}{' '}
              marked outcome unknown at startup. The signed payload was not
              rebroadcast.
            </InlineNotice>
          ) : null}

          {!online ? (
            <InlineNotice tone="warning">
              This browser is offline. Confirmation polling is paused until the
              connection returns.
            </InlineNotice>
          ) : null}

          {activityError === null ? null : (
            <InlineNotice tone="warning">{activityError}</InlineNotice>
          )}

          {loadError === null ? null : (
            <InlineNotice tone="danger">{loadError}</InlineNotice>
          )}
        </div>
      ) : null}

      {records.length === 0 ? (
        <div className="border-t border-line p-5">
          <div className="rounded-[12px] border border-dashed border-line bg-surface-muted/40 p-6 text-center">
            <span className="mx-auto grid size-10 place-items-center rounded-full bg-surface text-muted">
              <Icon name="activity" size={20} />
            </span>
            <p className="mt-3 text-sm font-medium">No local payments yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              No payments have been submitted from this browser profile.
              Confirmed and pending payments will appear here.
            </p>
          </div>
        </div>
      ) : (
        <>
          <p role="status" className="sr-only">
            Local activity updated. {records.length} records,{' '}
            {records.filter((record) => record.status === 'confirmed').length}{' '}
            confirmed.
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {records.map((record) => {
              const profile = profiles.find(
                (item) => item.id === record.nodeProfileId,
              )
              const reorgWarning = reorgWarningIds.includes(record.id)
              return (
                <li key={record.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="balance text-xl font-semibold">
                        {record.amount} units
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        To{' '}
                        <span className="break-all font-mono">
                          {record.recipient}
                        </span>
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[record.status]} dot>
                      {STATUS_LABEL[record.status]}
                    </Badge>
                  </div>

                  <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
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
                        <time dateTime={record.createdAt}>
                          {record.createdAt}
                        </time>
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-muted">Transaction hash</dt>
                      <dd className="font-mono break-all">
                        {record.transactionHash}
                      </dd>
                    </div>
                  </dl>

                  {record.status === 'submission_unknown' ? (
                    <InlineNotice tone="warning" className="mt-3">
                      The node did not confirm acceptance with a matching hash.
                      Do not retry the signed payload. This wallet never
                      rebroadcasts it automatically.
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
                      The reported confirmation count decreased. The node may
                      have reorganized; the wallet does not assert that a
                      reorganization occurred.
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
