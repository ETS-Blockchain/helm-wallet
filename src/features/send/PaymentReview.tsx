import type { ReactNode } from 'react'

import { Button, Card, InlineNotice } from '../../app/ui'
import type { PreparedPayment } from '../../lib/workflows/wallet'

export function PaymentReview({
  prepared,
  accountName,
  onBack,
  actions,
}: {
  prepared: PreparedPayment
  accountName: string
  onBack: () => void
  actions?: ReactNode
}) {
  const { plan, review } = prepared
  const change = plan.outputs[1]?.amount ?? 0n

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Review payment</h2>
          <p className="mt-1 text-sm text-muted">
            Check every field before signing. The review is bound to this exact
            account, node, recipient, amount, and UTXO order.
          </p>
        </div>
      </div>

      <dl className="mt-5 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
        <dt className="text-muted">From</dt>
        <dd>
          <span className="font-medium">{accountName}</span>
          <span className="mt-1 block break-all font-mono text-xs">
            {review.senderAddress}
          </span>
        </dd>

        <dt className="text-muted">Recipient</dt>
        <dd className="break-all font-mono text-xs">{review.recipient}</dd>

        <dt className="text-muted">Amount</dt>
        <dd className="font-semibold tabular">{review.amount} units</dd>

        <dt className="text-muted">Fee</dt>
        <dd className="tabular">{review.fee} units</dd>

        <dt className="text-muted">Change</dt>
        <dd className="tabular">
          {change > 0n ? `${change.toString()} units` : 'No change output'}
        </dd>

        <dt className="text-muted">Inputs</dt>
        <dd className="tabular">
          {plan.selectedUtxos.length}{' '}
          {plan.selectedUtxos.length === 1 ? 'UTXO' : 'UTXOs'}
        </dd>

        <dt className="text-muted">Node</dt>
        <dd>
          <span className="font-medium">{review.nodeName}</span>
          <span className="mt-1 block break-all font-mono text-xs">
            {plan.nodeProfile.baseUrl}
          </span>
        </dd>

        <dt className="text-muted">Network label</dt>
        <dd>{review.networkLabel} (user-assigned)</dd>

        <dt className="text-muted">Fingerprint</dt>
        <dd className="break-all font-mono text-xs">{review.fingerprint}</dd>
      </dl>

      <InlineNotice tone="warning" className="mt-5">
        Changing the account, node profile, recipient, or amount invalidates this
        review. The wallet also refetches UTXOs and rechecks the fingerprint
        before signing.
      </InlineNotice>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onBack}>
          Change payment
        </Button>
        {actions}
      </div>
    </Card>
  )
}
