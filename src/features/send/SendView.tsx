import { useApp } from '../../app/appContext'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  InlineNotice,
} from '../../app/ui'
import { PaymentReview } from './PaymentReview'
import { SubmissionResultView } from './SubmissionResultView'
import { usePaymentSubmission } from './usePaymentSubmission'
import { useSendDraft } from './useSendDraft'

const INPUT_CLASS =
  'mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm text-ink'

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
      <Card>
        <h2 className="text-lg font-semibold">No node profile selected</h2>
        <p className="mt-2 text-sm text-muted">
          Add the dedicated node or a custom compatible node before preparing a
          payment.
        </p>
        <div className="mt-4">
          <ButtonLink href="#/settings" size="sm">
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
    <Card>
      <h2 className="text-lg font-semibold">Prepare a payment</h2>
      <p className="mt-1 text-sm text-muted">
        Helm payments use integer units and zero fee. The wallet selects the
        smallest sufficient prefix of node-returned UTXOs.
      </p>

      <div className="mt-4 grid gap-3 rounded-xl border border-control-line bg-surface-muted/40 p-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted">From account</p>
          <p className="font-medium">{selectedAccount.name}</p>
          <p className="mt-1 break-all font-mono text-xs">
            {selectedAccount.address}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Node profile</p>
          <p className="font-medium">{selectedProfile.name}</p>
          <p className="mt-1 break-all font-mono text-xs">
            {selectedProfile.baseUrl}
          </p>
          <p className="mt-1 text-xs text-muted">
            Network label: {selectedProfile.networkLabel} (user-assigned)
          </p>
        </div>
      </div>

      <form
        className="mt-5 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void draft.prepare()
        }}
        noValidate
      >
        <div>
          <label htmlFor="send-recipient" className="text-sm font-medium">
            Recipient address
          </label>
          <input
            id="send-recipient"
            value={draft.recipient}
            onChange={(event) => draft.setRecipient(event.target.value)}
            className={`${INPUT_CLASS} font-mono`}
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
            className={`${INPUT_CLASS} tabular`}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-describedby="send-amount-help"
            placeholder="0"
          />
          <p id="send-amount-help" className="mt-1 text-xs text-muted">
            Positive whole units, no decimals. The fee is always zero.
          </p>
        </div>

        <div className="text-sm">
          {draft.cachedBalance === undefined ? (
            <p className="text-muted">
              Refresh node data to load the last known balance.
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-muted">Last known balance:</span>
              <span className="font-medium tabular">
                {draft.cachedBalance.amount} units
              </span>
              {draft.cachedBalance.stale ? (
                <Badge tone="warning">Stale</Badge>
              ) : null}
            </p>
          )}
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
            The payment inputs changed. Prepare the payment again to create a new
            review.
          </InlineNotice>
        ) : null}

        {draft.error === null ? null : (
          <InlineNotice tone="danger">{draft.error}</InlineNotice>
        )}
        {draft.notice === null ? null : (
          <InlineNotice tone="success">{draft.notice}</InlineNotice>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!draft.canPrepare}>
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
            {draft.refreshing ? 'Refreshing…' : 'Refresh node data'}
          </Button>
          <ButtonLink href="#/settings" size="sm" variant="ghost">
            Node settings
          </ButtonLink>
        </div>
      </form>
    </Card>
  )
}
