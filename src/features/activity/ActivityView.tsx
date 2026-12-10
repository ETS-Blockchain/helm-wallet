import { useEffect, useRef, useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Amount } from '../../app/Amount'
import { Icon } from '../../app/icons'
import { RelativeTime } from '../../app/RelativeTime'
import { formatExactTime, useNow } from '../../app/time'
import { shortAddress } from '../../lib/helm/units'
import type { ActivityStatus } from '../../lib/storage/db'
import { useAccountBalance } from '../accounts/useAccountBalance'
import { STATUS_CLASS, STATUS_TEXT, isPending } from './status'
import { TransactionDetailDialog } from './TransactionDetailDialog'
import { useWalletActivity } from './useWalletActivity'
import type { WalletActivityItem } from './useWalletActivity'

export function ActivityView() {
  const app = useApp()
  const {
    activityError,
    recoveredActivityCount,
    reorgWarningIds,
    profiles,
    online,
    advancedMode,
    pollActivityNow,
    selectedAccount,
    selectedProfile,
    profileVersion,
  } = app
  const balance = useAccountBalance(
    selectedAccount,
    selectedProfile,
    profileVersion,
  )
  const walletActivity = useWalletActivity(
    app,
    'all',
    balance.fetchedAt ?? '',
  )
  const now = useNow(30_000)
  const [announcement, setAnnouncement] = useState('')
  const [detail, setDetail] = useState<WalletActivityItem | null>(null)
  const previousStatuses = useRef<Map<string, ActivityStatus>>(new Map())

  useEffect(() => {
    const sent = walletActivity.items.filter(
      (item): item is Extract<WalletActivityItem, { kind: 'sent' }> =>
        item.kind === 'sent',
    )
    const previous = previousStatuses.current
    const justConfirmed = sent.filter(
      (item) =>
        item.record.status === 'confirmed' &&
        previous.has(item.record.id) &&
        previous.get(item.record.id) !== 'confirmed',
    )
    previousStatuses.current = new Map(
      sent.map((item) => [item.record.id, item.record.status]),
    )
    if (justConfirmed.length > 0) {
      const message =
        justConfirmed.length === 1
          ? 'Payment confirmed.'
          : `${justConfirmed.length} payments confirmed.`
      const timer = window.setTimeout(() => setAnnouncement(message), 0)
      return () => window.clearTimeout(timer)
    }
  }, [walletActivity.items])

  const sentCount = walletActivity.items.filter(
    (item) =>
      item.kind === 'sent' ||
      (item.kind === 'mempool' && item.direction === 'sent'),
  ).length
  const receivedCount = walletActivity.items.filter(
    (item) =>
      item.kind === 'received' ||
      (item.kind === 'mempool' && item.direction === 'received'),
  ).length
  const pendingCount = walletActivity.items.filter(
    (item) =>
      item.kind === 'mempool' ||
      (item.kind === 'sent' && isPending(item.record.status)),
  ).length

  function refresh(): void {
    walletActivity.retry()
    void pollActivityNow()
    if (selectedAccount !== null && selectedProfile !== null) {
      void balance.refresh()
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
            Activity
          </h2>
          <p className="mt-1 max-w-md text-[13px] leading-5 text-muted">
            Payments sent from this browser, incoming funds this wallet has
            seen, and wallet-relevant transactions waiting in the node
            mempool. Received entries show when the wallet first saw the
            funds, not the original payment time.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refresh()}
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
          You&rsquo;re offline. Confirmation checks and balance refresh are
          paused until you reconnect.
        </p>
      ) : null}

      {activityError === null ? null : (
        <p className="mt-4 text-[13px] leading-5 text-warning">{activityError}</p>
      )}

      {walletActivity.error === null ? null : (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-3 text-[13px] text-danger">
          <span>{walletActivity.error}</span>
          <button
            type="button"
            onClick={() => walletActivity.retry()}
            className="min-h-6 font-semibold underline-offset-2 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {walletActivity.pendingError === null ? null : (
        <p className="mt-4 text-[13px] leading-5 text-warning">
          {walletActivity.pendingError}
        </p>
      )}

      {walletActivity.items.length === 0 &&
      walletActivity.error === null ? (
        <div className="mt-8 rounded-[14px] border border-dashed border-line px-5 py-10 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-surface-muted text-muted">
            <Icon name="activity" size={20} />
          </span>
          <p className="mt-3 text-[15px] font-medium">No activity yet</p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] leading-5 text-muted">
            Money you send and receive will appear here.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <a
              href="#/send"
              className="inline-flex min-h-10 items-center rounded-[9px] bg-accent px-3.5 text-[13px] font-semibold text-accent-ink"
            >
              Send ɛ
            </a>
            <a
              href="#/receive"
              className="inline-flex min-h-10 items-center rounded-[9px] border border-control-line px-3.5 text-[13px] font-medium text-ink hover:bg-surface-muted"
            >
              Receive
            </a>
          </div>
        </div>
      ) : null}

      {walletActivity.items.length === 0 ? null : (
        <>
          <p className="mt-5 text-[12px] text-muted">
            {receivedCount} received · {sentCount} sent
            {pendingCount > 0 ? ` · ${pendingCount} pending` : ''}
          </p>
          <ul className="mt-1">
            {walletActivity.items.map((item) => {
              if (item.kind === 'received') {
                return (
                  <li key={item.id} className="border-b border-line py-4">
                    <a
                      href="#/activity"
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        event.preventDefault()
                        setDetail(item)
                      }}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <AddressMark
                        address={item.accountAddress}
                        size={38}
                        tone="ink"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="flex items-center gap-1.5 text-[14px] font-medium">
                            <Icon
                              name="arrow-down-left"
                              size={13}
                              className="text-muted"
                            />
                            Received into {item.accountName}
                          </p>
                          <Amount
                            micro={item.amount}
                            size="body"
                            sign="plus"
                            className="shrink-0"
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                          <span title="First seen by this wallet. Not the original payment time.">
                            First seen <RelativeTime value={item.at} now={now} />
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-muted">
                            {item.current ? 'In balance' : 'Spent'}
                          </span>
                        </div>
                      </div>
                    </a>

                    {advancedMode ? (
                      <details className="mt-3 rounded-[9px] border border-line bg-surface-muted/30">
                        <summary className="min-h-10 cursor-pointer px-3 py-2.5 text-[12px] font-medium">
                          Technical details
                        </summary>
                        <dl className="grid gap-2 border-t border-line px-3 py-2.5 text-[12px]">
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">Account</dt>
                            <dd>{item.accountName}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">First seen</dt>
                            <dd>{formatExactTime(item.at)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">Output</dt>
                            <dd className="tabular-nums">
                              {item.outputIndex}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-muted">Transaction hash</dt>
                            <dd className="mt-0.5 font-mono break-all">
                              {item.txHash}
                            </dd>
                          </div>
                        </dl>
                      </details>
                    ) : null}
                  </li>
                )
              }

              if (item.kind === 'mempool') {
                const sent = item.direction === 'sent'
                const profile = profiles.find(
                  (entry) => entry.id === item.nodeProfileId,
                )
                return (
                  <li key={item.id} className="border-b border-line py-4">
                    <a
                      href="#/activity"
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        event.preventDefault()
                        setDetail(item)
                      }}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <AddressMark
                        address={item.address}
                        size={38}
                        tone="ink"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="flex items-center gap-1.5 text-[14px] font-medium">
                            <Icon
                              name={
                                sent ? 'arrow-up-right' : 'arrow-down-left'
                              }
                              size={13}
                              className="text-muted"
                            />
                            {sent
                              ? `To ${shortAddress(item.address)}`
                              : `Received into ${item.accountName}`}
                          </p>
                          <Amount
                            micro={item.amount}
                            size="body"
                            sign={sent ? 'minus' : 'plus'}
                            className="shrink-0"
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                          <span>In mempool</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-[12px] font-semibold text-warning">
                            <span
                              aria-hidden="true"
                              className="size-1 rounded-full bg-current"
                            />
                            Pending
                          </span>
                        </div>
                      </div>
                    </a>

                    {advancedMode ? (
                      <details className="mt-3 rounded-[9px] border border-line bg-surface-muted/30">
                        <summary className="min-h-10 cursor-pointer px-3 py-2.5 text-[12px] font-medium">
                          Technical details
                        </summary>
                        <dl className="grid gap-2 border-t border-line px-3 py-2.5 text-[12px]">
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">Fee</dt>
                            <dd>
                              <Amount
                                micro={item.fee}
                                size="small"
                                tone="muted"
                              />
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">Node</dt>
                            <dd>
                              {profile?.name ?? item.nodeProfileId}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-muted">Direction</dt>
                            <dd>{sent ? 'Outgoing' : 'Incoming'}</dd>
                          </div>
                          <div>
                            <dt className="text-muted">Transaction hash</dt>
                            <dd className="mt-0.5 font-mono break-all">
                              {item.transactionHash}
                            </dd>
                          </div>
                        </dl>
                      </details>
                    ) : null}
                  </li>
                )
              }

              const record = item.record
              const profile = profiles.find(
                (entry) => entry.id === record.nodeProfileId,
              )
              const reorgWarning = reorgWarningIds.includes(record.id)
              return (
                <li key={item.id} className="border-b border-line py-4">
                  <a
                    href="#/activity"
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      event.preventDefault()
                      setDetail(item)
                    }}
                    className="flex w-full items-start gap-3 text-left"
                  >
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
                          sign="minus"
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
                  </a>

                  {reorgWarning && record.status !== 'orphaned' ? (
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

                  {record.status === 'orphaned' ? (
                    <p className="mt-2 text-[12px] leading-5 text-warning">
                      This payment is not on the canonical chain. It may have
                      been reorganized out; do not resend it until the activity
                      status is clear.
                    </p>
                  ) : null}

                  {record.status === 'rejected' &&
                  record.failureMessage !== undefined ? (
                    <p className="mt-2 text-[12px] leading-5 text-danger">
                      {record.failureMessage}
                    </p>
                  ) : null}

                  {advancedMode ? (
                    <details className="mt-3 rounded-[9px] border border-line bg-surface-muted/30">
                      <summary className="min-h-10 cursor-pointer px-3 py-2.5 text-[12px] font-medium">
                        Technical details
                      </summary>
                      <dl className="grid gap-2 border-t border-line px-3 py-2.5 text-[12px]">
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">Fee</dt>
                          <dd>
                            <Amount
                              micro={record.fee}
                              size="small"
                              tone="muted"
                            />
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

      <TransactionDetailDialog
        item={detail}
        onClose={() => setDetail(null)}
      />
    </div>
  )
}
