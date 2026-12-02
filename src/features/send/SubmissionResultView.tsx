import { Icon } from '../../app/icons'
import { Badge, Button, ButtonLink, Card, InlineNotice } from '../../app/ui'
import type { SubmissionResult } from '../../lib/workflows/submission'

const OUTCOME_TITLE: Record<SubmissionResult['outcome'], string> = {
  submitted: 'Transaction submitted',
  submission_unknown: 'Submission outcome unknown',
  rejected: 'Transaction rejected',
}

const OUTCOME_TONE = {
  submitted: 'success',
  submission_unknown: 'warning',
  rejected: 'danger',
} as const

export function SubmissionResultView({
  result,
  onReset,
}: {
  result: SubmissionResult
  onReset: () => void
}) {
  const { outcome, transactionHash, record } = result

  return (
    <Card padding="lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={
              outcome === 'submitted'
                ? 'grid size-10 place-items-center rounded-[11px] border border-success/30 bg-success-soft text-success'
                : outcome === 'rejected'
                  ? 'grid size-10 place-items-center rounded-[11px] border border-danger/30 bg-danger-soft text-danger'
                  : 'grid size-10 place-items-center rounded-[11px] border border-warning/30 bg-warning-soft text-warning'
            }
          >
            <Icon
              name={outcome === 'submitted' ? 'check' : 'alert'}
              size={20}
            />
          </span>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">
            {OUTCOME_TITLE[outcome]}
          </h2>
        </div>
        <Badge tone={OUTCOME_TONE[outcome]} dot>
          {outcome === 'submitted'
            ? 'Accepted'
            : outcome === 'rejected'
              ? 'Rejected'
              : 'Unknown'}
        </Badge>
      </div>

      {outcome === 'submitted' ? (
        <InlineNotice tone="success" className="mt-4">
          The node accepted the transaction with the matching local hash. It is
          not confirmed yet. Activity checks the reported confirmation count only
          while this tab is visible.
        </InlineNotice>
      ) : null}

      {outcome === 'submission_unknown' ? (
        <InlineNotice tone="warning" className="mt-4">
          The wallet did not receive a definitive HTTP 201 with the matching
          hash. Do not retry this signed payload. Check Activity for
          confirmations; if it never confirms, prepare a new payment explicitly.
        </InlineNotice>
      ) : null}

      {outcome === 'rejected' ? (
        <InlineNotice tone="danger" className="mt-4">
          The node definitively rejected the transaction with HTTP 400. Nothing
          was accepted. Prepare a new payment to try again.
        </InlineNotice>
      ) : null}

      <dl className="mt-5 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-muted">Transaction hash</dt>
        <dd className="font-mono text-xs break-all">{transactionHash}</dd>
        <dt className="text-muted">Amount</dt>
        <dd className="tabular">{record.amount} units</dd>
        <dt className="text-muted">Recipient</dt>
        <dd className="font-mono text-xs break-all">{record.recipient}</dd>
        <dt className="text-muted">Confirmations</dt>
        <dd className="tabular">
          {record.confirmations === '0'
            ? 'No confirmations reported'
            : record.confirmations}
        </dd>
        <dt className="text-muted">Node profile</dt>
        <dd>{record.nodeProfileId}</dd>
      </dl>

      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        <ButtonLink href="#/activity" size="sm">
          View activity
        </ButtonLink>
        <Button type="button" variant="secondary" size="sm" onClick={onReset}>
          Prepare another payment
        </Button>
      </div>
    </Card>
  )
}
