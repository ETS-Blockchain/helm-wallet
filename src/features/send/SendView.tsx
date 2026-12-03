import { useEffect, useRef, useState } from 'react'

import { useApp } from '../../app/appContext'
import { formatUnits } from '../../app/format'
import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  INPUT_CLASS,
  InlineNotice,
} from '../../app/ui'
import { PaymentReview } from './PaymentReview'
import { SubmissionResultView } from './SubmissionResultView'
import { usePaymentSubmission } from './usePaymentSubmission'
import { useSendDraft } from './useSendDraft'

const CONNECTION_LABEL = {
  idle: 'Not checked',
  checking: 'Checking…',
  ready: 'Ready',
  unreachable: 'Unreachable',
  incompatible: 'Incompatible',
} as const

const CONNECTION_TONE = {
  idle: 'neutral',
  checking: 'neutral',
  ready: 'success',
  unreachable: 'danger',
  incompatible: 'warning',
} as const

const PENDING_LABEL = {
  submitting: 'Submitting',
  submitted: 'Awaiting confirmation',
  submission_unknown: 'Outcome unknown',
} as const

function shortAddress(address: string): string {
  return address.length > 16
    ? `${address.slice(0, 8)}…${address.slice(-8)}`
    : address
}

export function SendView() {
  const app = useApp()
  const draft = useSendDraft(app)
  const submission = usePaymentSubmission(app)
  const { selectedAccount, selectedProfile, online, nodeConnection } = app
  const recipientRef = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const [focusAfterReset, setFocusAfterReset] = useState(0)

  useEffect(() => {
    if (draft.invalidField === 'recipient') {
      recipientRef.current?.focus()
    } else if (draft.invalidField === 'amount') {
      amountRef.current?.focus()
    }
  }, [draft.invalidField, draft.invalidFocusToken])

  useEffect(() => {
    if (focusAfterReset > 0) {
      recipientRef.current?.focus()
    }
  }, [focusAfterReset])

  if (selectedAccount === null) {
    return (
      <Card>
        <h2 className="text-lg font-semibold">No account selected</h2>
        <p className="mt-2 text-sm text-muted">
          Create or select an account before preparing a payment.
        </p>
        <div className="mt-4">
          <ButtonLink href="#/accounts" size="sm">
            Manage accounts
          </ButtonLink>
        </div>
      </Card>
    )
  }

  if (selectedProfile === null) {
    return (
      <Card className="max-w-2xl" padding="lg">
        <span className="grid size-11 place-items-center rounded-[12px] border border-line bg-surface-muted text-accent">
          <Icon name="node" size={22} />
        </span>
        <h2 className="mt-4 text-xl font-semibold tracking-[-0.02em]">
          No node profile selected
        </h2>
        <p className="mt-2 text-sm text-muted">
          Add the dedicated node or a custom compatible node before preparing a
          payment.
        </p>
        <ol className="mt-4 grid gap-2 text-sm text-muted">
          <li className="flex gap-2.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-semibold text-ink">
              1
            </span>
            Add a profile with a full http:// or https:// URL.
          </li>
          <li className="flex gap-2.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-semibold text-ink">
              2
            </span>
            Check the connection and confirm the user-assigned network label.
          </li>
          <li className="flex gap-2.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-semibold text-ink">
              3
            </span>
            Return here to prepare, review, and sign the payment.
          </li>
        </ol>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
          <ButtonLink href="#/settings" size="sm" variant="primary">
            <Icon name="plus" size={15} />
            Add a node profile
          </ButtonLink>
          <ButtonLink href="#/settings" size="sm" variant="ghost">
            Node settings
          </ButtonLink>
        </div>
      </Card>
    )
  }

  if (submission.result !== null) {
    return (
      <SubmissionResultView
        result={submission.result}
        onReset={() => {
          submission.reset()
          draft.clearPrepared()
          setFocusAfterReset((value) => value + 1)
        }}
      />
    )
  }

  if (draft.prepared !== null) {
    return (
      <PaymentReview
        prepared={draft.prepared}
        accountName={selectedAccount.name}
        onBack={() => {
          submission.reset()
          draft.clearPrepared()
          setFocusAfterReset((value) => value + 1)
        }}
        actions={
          <div className="grid gap-2">
            {!online ? (
              <InlineNotice tone="warning">
                The browser reports no network connection. Confirm and send is
                disabled until it reports a connection.
              </InlineNotice>
            ) : null}
            {submission.error === null ? null : (
              <InlineNotice tone="danger">{submission.error}</InlineNotice>
            )}
            <Button
              type="button"
              onClick={() => {
                void submission.submit(draft.prepared!)
              }}
              disabled={submission.submitting || !online}
            >
              <Icon name="shield" size={16} />
              {submission.submitting
                ? 'Signing and sending…'
                : 'Confirm and send'}
            </Button>
          </div>
        }
      />
    )
  }

  const nodeBlocked =
    nodeConnection === 'unreachable' || nodeConnection === 'incompatible'
  const missingFields =
    draft.recipient.trim().length === 0 || draft.amount.trim().length === 0

  return (
    <div className="grid gap-5">
      <Card padding="lg">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">
            Prepare a payment
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Send whole Helm units. There is no fee, decimals are unsupported,
            and a submitted payment is irreversible.
          </p>
        </div>

        <section
          aria-labelledby="send-source-heading"
          data-testid="send-source-context"
          className="mt-4 rounded-[12px] border border-line bg-surface-muted/40 p-4"
        >
          <h3
            id="send-source-heading"
            className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase"
          >
            Payment source
          </h3>

          <div className="mt-3 flex items-start gap-2.5">
            <AddressMark address={selectedAccount.address} size={32} />
            <div className="min-w-0">
              <p className="text-sm font-medium">{selectedAccount.name}</p>
              <p className="font-mono text-xs break-all text-muted">
                {selectedAccount.address}
              </p>
            </div>
          </div>

          <div
            data-testid="send-balance"
            className="mt-3 rounded-[10px] border border-line bg-surface p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Node-reported balance
              </span>
              {draft.balance.freshness === 'stale' ? (
                <Badge tone="warning" dot>
                  Stale
                </Badge>
              ) : null}
            </div>
            {draft.balance.freshness === 'loading' ? (
              <p className="mt-1 text-lg font-semibold">Loading…</p>
            ) : draft.balance.freshness === 'unknown' ? (
              <p className="mt-1 text-lg font-semibold">Unknown</p>
            ) : (
              <p className="balance mt-1 text-lg font-semibold">
                {draft.balance.amount === null
                  ? 'Unknown'
                  : `${formatUnits(draft.balance.amount)} units`}
              </p>
            )}
            {draft.balance.freshness === 'fresh' ||
            draft.balance.freshness === 'stale' ? (
              <p className="mt-1 text-xs text-muted">
                {draft.balance.freshness === 'stale'
                  ? 'Last successful refresh '
                  : 'Updated '}
                {draft.balance.fetchedAt === null ? null : (
                  <time dateTime={draft.balance.fetchedAt}>
                    {new Date(draft.balance.fetchedAt).toLocaleString()}
                  </time>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted">
                {draft.balance.freshness === 'loading'
                  ? 'Reading the last successful node balance.'
                  : 'No successful node read yet. Refresh node data to load the balance.'}
              </p>
            )}
          </div>

          {draft.balance.pending.length > 0 ? (
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                Pending payments
              </p>
              <ul className="mt-1 grid gap-1">
                {draft.balance.pending.map((pending) => (
                  <li
                    key={pending.activityId}
                    className="flex flex-wrap items-baseline gap-1 text-sm"
                  >
                    <span className="font-medium text-warning">
                      {PENDING_LABEL[pending.status]}
                    </span>
                    <span className="text-muted">·</span>
                    <span className="tabular">
                      {formatUnits(pending.amount)} units
                    </span>
                    <span className="text-muted">to</span>
                    <span className="font-mono text-xs">
                      {shortAddress(pending.recipient)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted">
                Unresolved payments are not subtracted locally; the node balance
                may still include them.
              </p>
            </div>
          ) : null}

          <div className="mt-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Icon name="node" size={15} className="text-muted" />
              <span className="font-medium">{selectedProfile.name}</span>
              <span className="text-muted">·</span>
              <span className="text-muted">
                {selectedProfile.networkLabel} (user-assigned)
              </span>
              <Badge tone={CONNECTION_TONE[nodeConnection]}>
                {CONNECTION_LABEL[nodeConnection]}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              The network label is your own. A node check does not prove chain
              identity.
            </p>
          </div>

          <details className="mt-3 rounded-[10px] border border-line bg-surface px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">
              Technical details
            </summary>
            <dl className="mt-2 grid gap-2 text-xs">
              <div>
                <dt className="text-muted">Node URL</dt>
                <dd className="font-mono break-all">{selectedProfile.baseUrl}</dd>
              </div>
              <div>
                <dt className="text-muted">Selection policy</dt>
                <dd>
                  The wallet selects the smallest set of your funds that covers
                  the amount, in node-returned order, up to 255 inputs.
                </dd>
              </div>
            </dl>
          </details>
        </section>

        {draft.reviewStale ? (
          <InlineNotice tone="info" className="mt-4">
            The payment inputs changed. Review the payment again to create a new
            review.
          </InlineNotice>
        ) : null}

        <form
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void draft.prepare()
          }}
          noValidate
        >
          <div className="grid gap-4 2xl:grid-cols-2 2xl:gap-6">
            <div>
              <label htmlFor="send-recipient" className="text-sm font-medium">
                Recipient address
              </label>
              <input
                ref={recipientRef}
                id="send-recipient"
                value={draft.recipient}
                onChange={(event) => draft.setRecipient(event.target.value)}
                className={`${INPUT_CLASS} font-mono text-base`}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={draft.recipientError !== null}
                aria-describedby={
                  draft.recipientError === null
                    ? 'send-recipient-help'
                    : 'send-recipient-help send-recipient-error'
                }
                placeholder="64 hexadecimal characters"
              />
              <p id="send-recipient-help" className="mt-1 text-sm text-muted">
                Exactly 64 hexadecimal characters (32 bytes). Uppercase hex is
                normalized to lowercase.
              </p>
              {draft.recipientError === null ? null : (
                <p
                  id="send-recipient-error"
                  role="alert"
                  className="mt-1 text-sm font-medium text-danger"
                >
                  {draft.recipientError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="send-amount" className="text-sm font-medium">
                Amount (Helm units)
              </label>
              <input
                ref={amountRef}
                id="send-amount"
                value={draft.amount}
                onChange={(event) => draft.setAmount(event.target.value)}
                className={`${INPUT_CLASS} tabular text-lg font-medium`}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                aria-invalid={draft.amountError !== null}
                aria-describedby={
                  draft.amountError === null
                    ? 'send-amount-help'
                    : 'send-amount-help send-amount-error'
                }
                placeholder="0"
              />
              <p id="send-amount-help" className="mt-1 text-sm text-muted">
                Positive whole units. Decimals are unsupported. The fee is 0
                units.
              </p>
              {draft.amountError === null ? null : (
                <p
                  id="send-amount-error"
                  role="alert"
                  className="mt-1 text-sm font-medium text-danger"
                >
                  {draft.amountError}
                </p>
              )}
            </div>
          </div>

          {!online ? (
            <InlineNotice tone="warning">
              The browser reports no network connection. Preparation and refresh
              are disabled until it reports a connection.
            </InlineNotice>
          ) : nodeBlocked ? (
            <InlineNotice tone="warning">
              The last node check reported {nodeConnection}. Refresh node data or
              review the profile before preparing a payment.
            </InlineNotice>
          ) : null}

          {!online || nodeBlocked ? null : nodeConnection === 'checking' ? (
            <p className="text-sm text-muted">
              Checking the node connection. Review becomes available when the
              check finishes.
            </p>
          ) : app.reconciliationReady === false ? (
            <p className="text-sm text-danger">
              {app.reconciliationError ??
                'Balance reconciliation could not be completed. Retry it from Home technical details.'}
            </p>
          ) : !draft.balance.canPrepare ? (
            <p className="text-sm text-muted">
              Balance reconciliation is still in progress. Review becomes
              available when it finishes.
            </p>
          ) : !draft.canPrepare && !draft.preparing && missingFields ? (
            <p className="text-sm text-muted">
              Enter a recipient address and amount to review the payment.
            </p>
          ) : null}

          {draft.error === null ? null : (
            <InlineNotice tone="danger">{draft.error}</InlineNotice>
          )}
          {draft.notice === null ? null : (
            <InlineNotice tone="success" live>
              {draft.notice}
            </InlineNotice>
          )}

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button type="submit" disabled={!draft.canPrepare}>
              <Icon name="arrow-up-right" size={16} />
              {draft.preparing ? 'Preparing…' : 'Review payment'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void draft.refreshNode()
              }}
              disabled={!online || draft.refreshing}
            >
              <Icon name="refresh" size={15} />
              {draft.refreshing ? 'Refreshing…' : 'Refresh node data'}
            </Button>
            <ButtonLink href="#/settings" size="sm" variant="ghost">
              Node settings
            </ButtonLink>
          </div>
        </form>

        <div className="mt-5 rounded-[12px] border border-line bg-surface-muted/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Icon name="shield" size={15} className="text-accent" />
            Signed locally
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            The node receives only the finished signed transaction. Your private
            key never leaves this browser.
          </p>
        </div>
      </Card>
    </div>
  )
}
