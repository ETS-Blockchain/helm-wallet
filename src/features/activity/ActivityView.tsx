import { useEffect, useState } from 'react'

import { useApp } from '../../app/appContext'
import { formatUnits } from '../../app/format'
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

const STATUS_DETAIL: Record<ActivityStatus, string> = {
  submitting: 'Submission in progress; the node has not accepted it yet.',
  submitted: 'Accepted by the node, not confirmed.',
  confirmed: 'Confirmed by the node.',
  submission_unknown: 'The node did not confirm acceptance.',
  rejected: 'Definitively rejected by the node.',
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

const FRIENDLY_DATE = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})

function friendlyDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : FRIENDLY_DATE.format(date)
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
          setLoadError(
            'Local sent payments could not be read from this browser.',
          )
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
              Sent payments
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Payments submitted from this browser profile. This local list is
            outgoing-only: incoming payment history and payments made from other
            browser profiles are unavailable, and it is not complete transaction
            history.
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
              The browser reports no network connection. Confirmation polling is paused until it reports a connection.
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
            <p className="mt-3 text-sm font-medium">
              No payments have been submitted from this browser profile yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              When you send a payment, its amount, recipient, date, and status
              appear here. This local list is outgoing-only and not complete
              transaction history, so incoming payments and payments sent from
              other browser profiles are unavailable.
            </p>
          </div>
        </div>
      ) : (
        <>
          <p role="status" className="sr-only">
            Sent payments updated. {records.length} records,{' '}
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
                    <div className="min-w-0">
                      <p className="balance text-xl font-semibold">
                        {formatUnits(record.amount)} units
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        To{' '}
                        <span className="break-all font-mono">
                          {record.recipient}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        <time dateTime={record.createdAt}>
                          {friendlyDate(record.createdAt)}
                        </time>
                      </p>
                    </div>
                    <div className="max-w-xs sm:text-right">
                      <Badge tone={STATUS_TONE[record.status]} dot>
                        {STATUS_LABEL[record.status]}
                      </Badge>
                      <p className="mt-1 text-sm text-muted">
                        {STATUS_DETAIL[record.status]}
                      </p>
                      <p className="mt-1 text-sm text-muted tabular">
                        {confirmationText(record)}
                      </p>
                    </div>
                  </div>

                  <details className="mt-4 rounded-[10px] border border-line bg-surface-muted/30">
                    <summary className="min-h-11 cursor-pointer px-3.5 py-3 text-sm font-medium text-ink">
                      Transaction details
                    </summary>
                    <dl className="grid gap-x-6 gap-y-2 border-t border-line px-3.5 py-3 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="text-muted">Fee</dt>
                        <dd className="tabular">
                          {formatUnits(record.fee)} units
                        </dd>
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
                        <dt className="text-muted">Exact timestamp</dt>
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
                  </details>

                  {record.status === 'submission_unknown' ? (
                    <InlineNotice tone="warning" className="mt-3">
                      The node did not confirm acceptance with a matching hash.
                      Do not retry the signed payload. This wallet never
                      rebroadcasts it automatically. If the payment was accepted,
                      preparing another one may create a duplicate payment;
                      check this record&apos;s confirmation status first.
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
