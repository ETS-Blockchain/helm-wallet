import type { ReactNode } from 'react'

import { Icon } from '../../app/icons'
import { Badge, Button, Card, InlineNotice } from '../../app/ui'
import type { PreparedPayment } from '../../lib/workflows/wallet'

function Row({
  label,
  children,
  mono = false,
}: {
  label: string
  children: ReactNode
  mono?: boolean
}) {
  return (
    <div className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-xs text-muted sm:text-sm">{label}</dt>
      <dd
        className={
          mono
            ? 'font-mono text-xs break-all'
            : 'text-sm'
        }
      >
        {children}
      </dd>
    </div>
  )
}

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
    <Card padding="lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">
            Review payment
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Check every field before signing. The review is bound to this exact
            account, node, recipient, amount, and UTXO order.
          </p>
        </div>
        <Badge tone="warning" dot>
          Not signed yet
        </Badge>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
        <div>
          <div className="rounded-[12px] border border-line bg-surface-muted/50 p-4">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              Amount
            </p>
            <p className="balance mt-1 text-3xl font-semibold">
              {review.amount} units
            </p>
            <p className="mt-1 text-xs text-muted">
              Zero fee · {plan.selectedUtxos.length}{' '}
              {plan.selectedUtxos.length === 1 ? 'UTXO' : 'UTXOs'} selected
            </p>
          </div>

          <dl className="mt-4">
            <Row label="From">
              <span className="font-medium">{accountName}</span>
              <span className="mt-0.5 block font-mono text-xs break-all text-muted">
                {review.senderAddress}
              </span>
            </Row>

            <Row label="Recipient" mono>
              {review.recipient}
            </Row>

            <Row label="Fee">
              <span className="tabular">{review.fee} units</span>
            </Row>

            <Row label="Change">
              <span className="tabular">
                {change > 0n ? `${change.toString()} units` : 'No change output'}
              </span>
            </Row>

            <Row label="Inputs">
              <span className="tabular">
                {plan.selectedUtxos.length}{' '}
                {plan.selectedUtxos.length === 1 ? 'UTXO' : 'UTXOs'}
              </span>
            </Row>

            <Row label="Node">
              <span className="font-medium">{review.nodeName}</span>
              <span className="mt-0.5 block font-mono text-xs break-all text-muted">
                {plan.nodeProfile.baseUrl}
              </span>
            </Row>

            <Row label="Network label">
              {review.networkLabel} (user-assigned)
            </Row>

            <Row label="Fingerprint" mono>
              {review.fingerprint}
            </Row>
          </dl>
        </div>

        <aside className="grid gap-3">
          <InlineNotice tone="warning">
            Changing the account, node profile, recipient, or amount invalidates
            this review. The wallet also refetches UTXOs and rechecks the
            fingerprint before signing.
          </InlineNotice>
          <div className="rounded-[10px] border border-line bg-surface-muted/40 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Icon name="lock" size={14} className="text-accent" />
              Signing happens locally
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              The signed transaction is the only thing sent to the node.
            </p>
          </div>
        </aside>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button type="button" variant="secondary" onClick={onBack}>
          Change payment
        </Button>
        {actions}
      </div>
    </Card>
  )
}
