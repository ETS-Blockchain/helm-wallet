import { useApp } from '../../app/appContext'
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

export function SendView() {
  const app = useApp()
  const draft = useSendDraft(app)
  const submission = usePaymentSubmission(app)
  const { selectedAccount, selectedProfile, online, nodeConnection } = app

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
        }}
        actions={
          <div className="grid gap-2">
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
                ? 'Signing and submitting…'
                : 'Sign and submit'}
            </Button>
          </div>
        }
      />
    )
  }

  const nodeBlocked =
    nodeConnection === 'unreachable' || nodeConnection === 'incompatible'

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              Prepare a payment
            </h2>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Helm payments use integer units and a zero fee. The wallet selects
              the smallest sufficient prefix of node-returned UTXOs.
            </p>
          </div>
          <Badge tone="accent">Zero fee</Badge>
        </div>

        <form
          className="mt-5 grid gap-4"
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
                id="send-recipient"
                value={draft.recipient}
                onChange={(event) => draft.setRecipient(event.target.value)}
                className={`${INPUT_CLASS} font-mono text-xs`}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="send-recipient-help"
                placeholder="64 hexadecimal characters"
              />
              <p id="send-recipient-help" className="mt-1 text-xs text-muted">
                Exactly 32 bytes. Uppercase hex is normalized to lowercase.
              </p>
            </div>

            <div>
              <label htmlFor="send-amount" className="text-sm font-medium">
                Amount (integer units)
              </label>
              <input
                id="send-amount"
                value={draft.amount}
                onChange={(event) => draft.setAmount(event.target.value)}
                className={`${INPUT_CLASS} tabular text-lg font-medium`}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                aria-describedby="send-amount-help"
                placeholder="0"
              />
              <p id="send-amount-help" className="mt-1 text-xs text-muted">
                Positive whole units, no decimals. The fee is always zero.
              </p>
              <div className="mt-2 text-sm">
                {draft.cachedBalance === undefined ? (
                  <p className="text-xs text-muted">
                    Refresh node data to load the last known balance.
                  </p>
                ) : (
                  <p className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted">Last known balance:</span>
                    <span className="font-medium tabular">
                      {draft.cachedBalance.amount} units
                    </span>
                    {draft.cachedBalance.stale ? (
                      <Badge tone="warning" dot>
                        Stale
                      </Badge>
                    ) : null}
                  </p>
                )}
              </div>
            </div>
          </div>

          {!online ? (
            <InlineNotice tone="warning">
              This browser is offline. Preparation and refresh are disabled.
            </InlineNotice>
          ) : null}

          {nodeBlocked ? (
            <InlineNotice tone="warning">
              The last node check reported {nodeConnection}. Refresh node data or
              review the profile before preparing a payment.
            </InlineNotice>
          ) : null}

          {draft.reviewStale ? (
            <InlineNotice tone="info">
              The payment inputs changed. Prepare the payment again to create a
              new review.
            </InlineNotice>
          ) : null}

          {draft.error === null ? null : (
            <InlineNotice tone="danger">{draft.error}</InlineNotice>
          )}
          {draft.notice === null ? null : (
            <InlineNotice tone="success">{draft.notice}</InlineNotice>
          )}

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button type="submit" disabled={!draft.canPrepare}>
              <Icon name="arrow-up-right" size={16} />
              {draft.preparing ? 'Preparing…' : 'Prepare payment'}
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
      </Card>

      <aside className="grid gap-4">
        <Card>
          <h3 className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
            Payment context
          </h3>

          <div className="mt-3 flex items-center gap-2.5">
            <AddressMark address={selectedAccount.address} size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {selectedAccount.name}
              </p>
              <p className="truncate font-mono text-[10px] text-muted">
                {selectedAccount.address.slice(0, 8)}…
                {selectedAccount.address.slice(-8)}
              </p>
            </div>
          </div>

          <dl className="mt-4 grid gap-0 text-xs">
            <div className="flex items-baseline justify-between gap-2 border-t border-line py-2">
              <dt className="text-muted">Node</dt>
              <dd className="max-w-[10rem] truncate text-right font-medium">
                {selectedProfile.name}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-line py-2">
              <dt className="text-muted">Fee</dt>
              <dd className="font-medium tabular">0 units</dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-line py-2">
              <dt className="text-muted">Network label</dt>
              <dd className="text-right font-medium">
                {selectedProfile.networkLabel}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            The label is assigned by you. The Helm API does not prove chain
            identity.
          </p>
        </Card>

        <div className="rounded-[12px] border border-line bg-surface-muted/50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Icon name="shield" size={15} className="text-accent" />
            Signed locally
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            The node receives only the finished signed transaction. Your private
            key never leaves this browser.
          </p>
        </div>
      </aside>
    </div>
  )
}
