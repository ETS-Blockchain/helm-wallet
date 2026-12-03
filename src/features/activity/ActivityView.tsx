import { useEffect, useRef, useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Amount } from '../../app/Amount'
import { Icon } from '../../app/icons'
import { RelativeTime } from '../../app/RelativeTime'
import { formatExactTime, useNow } from '../../app/time'
import { shortAddress } from '../../lib/helm/units'
import type { ActivityRecord, ActivityStatus } from '../../lib/storage/db'

const STATUS_TEXT: Record<ActivityStatus, string> = {
  submitting: 'Pending',
  submitted: 'Pending',
  confirmed: 'Confirmed',
  submission_unknown: 'Outcome unknown',
  rejected: 'Rejected',
}

const STATUS_CLASS: Record<ActivityStatus, string> = {
  submitting: 'text-warning',
  submitted: 'text-warning',
  confirmed: 'text-muted',
  submission_unknown: 'text-warning',
  rejected: 'text-danger',
}

function isPending(status: ActivityStatus): boolean {
  return status === 'submitting' || status === 'submitted'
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
    advancedMode,
    pollActivityNow,
  } = useApp()
  const now = useNow(30_000)
  const [records, setRecords] = useState<ActivityRecord[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const previousStatuses = useRef<Map<string, ActivityStatus>>(new Map())

  useEffect(() => {
    let cancelled = false
    if (services === null) {
      return
    }
    void (async () => {
      try {
        const list = await services.repos.activity.list()
        if (!cancelled) {
          const sorted = [...list].sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt),
          )
          const previous = previousStatuses.current
          const justConfirmed = sorted.filter(
            (record) =>
              record.status === 'confirmed' &&
              previous.has(record.id) &&
              previous.get(record.id) !== 'confirmed',
          )
          previousStatuses.current = new Map(
            sorted.map((record) => [record.id, record.status]),
          )
          if (justConfirmed.length > 0) {
            setAnnouncement(
              justConfirmed.length === 1
                ? 'Payment confirmed.'
                : `${justConfirmed.length} payments confirmed.`,
            )
          }
          setRecords(sorted)
          setLoadError(null)
        }
      } catch {
        if (!cancelled) {
          setLoadError('Activity could not be read from this browser.')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activityVersion, retryToken, services])

  const pendingCount = records.filter((record) => isPending(record.status)).length

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
            Activity
          </h2>
          <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">
            Payments sent from this browser. Incoming payments are not shown.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void pollActivityNow()
          }}
          disabled={!online}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[9px] border border-control-line px-3 text-[13px] font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="refresh" size={14} />
          Refresh
        </button>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {recoveredActivityCount > 0 ? (
        <p className="mt-4 rounded-[10px] border border-warning/30 bg-warning-soft px-3.5 py-3 text-[13px] leading-5 text-warning">
          {recoveredActivityCount}{' '}
          {recoveredActivityCount === 1
            ? 'interrupted payment was'
            : 'interrupted payments were'}{' '}
          marked outcome unknown at startup. Nothing was resent.
        </p>
      ) : null}

      {!online ? (
        <p className="mt-4 text-[13px] leading-5 text-muted">
          You&rsquo;re offline. Confirmation checks are paused until you
          reconnect.
        </p>
      ) : null}

      {activityError === null ? null : (
        <p className="mt-4 text-[13px] leading-5 text-warning">{activityError}</p>
      )}

      {loadError === null ? null : (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-3 text-[13px] text-danger">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setRetryToken((value) => value + 1)}
            className="font-semibold underline-offset-2 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {records.length === 0 && loadError === null ? (
        <div className="mt-8 rounded-[14px] border border-dashed border-line px-5 py-10 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-surface-muted text-muted">
            <Icon name="activity" size={20} />
          </span>
          <p className="mt-3 text-[15px] font-medium">No payments yet</p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] leading-5 text-muted">
            Payments you send appear here with their status.
          </p>
          <a
            href="#/send"
            className="mt-4 inline-flex min-h-10 items-center rounded-[9px] bg-accent px-3.5 text-[13px] font-semibold text-accent-ink"
          >
            Send ɛ
          </a>
        </div>
      ) : null}

      {records.length === 0 ? null : (
        <>
          <p className="mt-5 text-[12px] text-muted">
            {records.length} {records.length === 1 ? 'payment' : 'payments'}
            {pendingCount > 0
              ? ` · ${pendingCount} pending`
              : ''}
          </p>
          <ul className="mt-1">
            {records.map((record) => {
              const profile = profiles.find(
                (item) => item.id === record.nodeProfileId,
              )
              const reorgWarning = reorgWarningIds.includes(record.id)
              return (
                <li key={record.id} className="border-b border-line py-4">
                  <div className="flex items-start gap-3">
                    <AddressMark
                      address={record.recipient}
                      size={38}
                      tone="ink"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="flex items-center gap-1.5 text-[14px] font-medium">
                          <Icon
                            name="arrow-up-right"
                            size={13}
                            className="text-muted"
                          />
                          To {shortAddress(record.recipient)}
                        </p>
                        <Amount
                          micro={record.amount}
                          size="body"
                          signed
                          className="shrink-0"
                        />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                        <RelativeTime value={record.createdAt} now={now} />
                        <span aria-hidden="true">·</span>
                        {isPending(record.status) ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-[12px] font-semibold text-warning">
                            <span
                              aria-hidden="true"
                              className="size-1 rounded-full bg-current"
                            />
                            Pending
                          </span>
                        ) : (
                          <span
                            className={STATUS_CLASS[record.status]}
                            title={formatExactTime(record.createdAt)}
                          >
                            {STATUS_TEXT[record.status]}
                          </span>
                        )}
                        {record.status === 'confirmed' ? (
                          <span className="text-muted">
                            · {record.confirmations} confirmation
                            {record.confirmations === '1' ? '' : 's'}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {reorgWarning ? (
                    <p className="mt-2 text-[12px] leading-5 text-warning">
                      The confirmation count went down. The payment may have
                      been reorganized.
                    </p>
                  ) : null}

                  {record.status === 'submission_unknown' ? (
                    <p className="mt-2 text-[12px] leading-5 text-warning">
                      The service did not confirm this payment. Do not send it
                      again. Check with the recipient before retrying.
                    </p>
                  ) : null}

                  {advancedMode ? (
                    <details className="mt-3 rounded-[9px] border border-line bg-surface-muted/30">
                      <summary className="min-h-10 cursor-pointer px-3 py-2.5 text-[12px] font-medium">
                        Advanced details
                      </summary>
                      <dl className="grid gap-2 border-t border-line px-3 py-2.5 text-[12px]">
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">Fee</dt>
                          <dd>
                            <Amount micro={record.fee} size="small" tone="muted" />
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">Node</dt>
                          <dd>{profile?.name ?? record.nodeProfileId}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">Recorded</dt>
                          <dd>{formatExactTime(record.createdAt)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">Transaction hash</dt>
                          <dd className="mt-0.5 font-mono break-all">
                            {record.transactionHash}
                          </dd>
                        </div>
                      </dl>
                    </details>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
