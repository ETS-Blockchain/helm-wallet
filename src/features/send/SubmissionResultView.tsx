import { useEffect, useRef } from 'react'

import { formatUnits } from '../../app/format'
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
  const headingRef = useRef<HTMLHeadingElement>(null)
  const unknown = outcome === 'submission_unknown'
  const rejected = outcome === 'rejected'

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  return (
    <Card padding="lg">
      <p role="status" aria-live="polite" className="sr-only">
        {OUTCOME_TITLE[outcome]}.
      </p>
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
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-xl font-semibold tracking-[-0.02em] outline-none"
          >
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
          The node accepted this payment, but it is not confirmed yet. Check
          Sent payments for confirmation updates while this tab remains visible.
        </InlineNotice>
      ) : null}

      {unknown ? (
        <InlineNotice tone="warning" className="mt-4">
          The wallet could not confirm whether the node accepted this payment.
          It may have been accepted. Do not retry this signed payload, and do
          not create an immediate duplicate. Check Sent payments for
          confirmations.
        </InlineNotice>
      ) : null}

      {result.persistenceWarning === undefined ||
      result.persistenceWarning === null ? null : (
        <InlineNotice tone="danger" className="mt-4">
          {result.persistenceWarning}
        </InlineNotice>
      )}

      {rejected ? (
        <InlineNotice tone="danger" className="mt-4">
          The node definitively rejected this payment. Nothing was accepted.
          Prepare a new payment only if appropriate.
        </InlineNotice>
      ) : null}

      <dl className="mt-5 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-muted">Transaction hash</dt>
        <dd className="font-mono text-xs break-all">{transactionHash}</dd>
        <dt className="text-muted">Amount</dt>
        <dd className="tabular">{formatUnits(record.amount)} units</dd>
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

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex flex-wrap gap-2">
          {rejected ? (
            <>
              <Button type="button" size="sm" onClick={onReset}>
                Prepare another payment
              </Button>
              <ButtonLink href="#/activity" variant="secondary" size="sm">
                View sent payments
              </ButtonLink>
            </>
          ) : (
            <>
              <ButtonLink href="#/activity" variant="primary" size="sm">
                View sent payments
              </ButtonLink>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onReset}
              >
                Prepare another payment
              </Button>
            </>
          )}
        </div>
        {unknown ? (
          <p className="mt-2 text-sm text-muted">
            Only prepare another payment if Sent payments does not show this
            payment. A duplicate payment cannot be cancelled.
          </p>
        ) : null}
      </div>
    </Card>
  )
}
