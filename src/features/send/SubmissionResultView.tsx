import { Button, ButtonLink, Card, InlineNotice } from '../../app/ui'
import type { SubmissionResult } from '../../lib/workflows/submission'

const OUTCOME_TITLE: Record<SubmissionResult['outcome'], string> = {
  submitted: 'Transaction submitted',
  submission_unknown: 'Submission outcome unknown',
  rejected: 'Transaction rejected',
}

export function SubmissionResultView({
  result,
  onReset,
}: {
  result: SubmissionResult
  onReset: () => void
}) {
  const { outcome, transactionHash, record } = result

  return (
    <Card>
      <h2 className="text-lg font-semibold">{OUTCOME_TITLE[outcome]}</h2>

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

      <dl className="mt-4 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-muted">Transaction hash</dt>
        <dd className="break-all font-mono text-xs">{transactionHash}</dd>
        <dt className="text-muted">Amount</dt>
        <dd className="tabular">{record.amount} units</dd>
        <dt className="text-muted">Recipient</dt>
        <dd className="break-all font-mono text-xs">{record.recipient}</dd>
        <dt className="text-muted">Confirmations</dt>
        <dd className="tabular">
          {record.confirmations === '0'
            ? 'No confirmations reported'
            : record.confirmations}
        </dd>
        <dt className="text-muted">Node profile</dt>
        <dd>{record.nodeProfileId}</dd>
      </dl>

      <div className="mt-5 flex flex-wrap gap-2">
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
