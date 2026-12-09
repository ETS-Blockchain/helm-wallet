import { useEffect, useRef, useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Amount } from '../../app/Amount'
import { Icon } from '../../app/icons'
import {
  amountUnitSymbol,
  formatAmountInput,
  shortAddress,
} from '../../lib/helm/units'
import {
  ZERO_ADDRESS_DATA,
  formatPaymentAddress,
} from '../../lib/helm/address'
import { PaymentReview } from './PaymentReview'
import { RecipientManagerDialog } from './RecipientManagerDialog'
import { ScanAddressDialog } from './ScanAddressDialog'
import { SubmissionResultView } from './SubmissionResultView'
import { usePaymentSubmission } from './usePaymentSubmission'
import { useSendDraft } from './useSendDraft'
import { useRecentRecipients, useRecipients } from './useRecipients'

const FIELD_CLASS =
  'min-h-12 w-full rounded-[10px] border border-control-line bg-surface text-[14px] text-ink placeholder:text-muted/60 transition-[border-color,box-shadow] duration-150 hover:border-ink/50 focus:border-focus'

export function SendView() {
  const app = useApp()
  const recipients = useRecipients(app)
  const recent = useRecentRecipients(app, recipients.items)
  const draft = useSendDraft(app, recipients.items)
  const submission = usePaymentSubmission(app)
  const {
    selectedAccount,
    selectedProfile,
    online,
    nodeConnection,
    advancedMode,
    vaultStatus,
    unit,
  } = app
  const recipientRef = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const feeRef = useRef<HTMLInputElement>(null)
  const [focusAfterReset, setFocusAfterReset] = useState(0)
  const [scanOpen, setScanOpen] = useState(false)
  const [managerOpen, setManagerOpen] = useState(false)
  const [pasteMessage, setPasteMessage] = useState<string | null>(null)

  useEffect(() => {
    if (draft.invalidField === 'recipient') {
      recipientRef.current?.focus()
    } else if (draft.invalidField === 'amount') {
      amountRef.current?.focus()
    } else if (draft.invalidField === 'fee') {
      feeRef.current?.focus()
    }
  }, [draft.invalidField, draft.invalidFocusToken])

  useEffect(() => {
    if (focusAfterReset > 0) {
      recipientRef.current?.focus()
    }
  }, [focusAfterReset])

  if (selectedAccount === null) {
    return (
      <div className="py-6">
        <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
          Add an account to send ɛ
        </h2>
        <p className="mt-2 max-w-md text-[14px] leading-6 text-muted">
          Accounts are free and stay in this browser.
        </p>
        <a
          href="#/accounts"
          className="mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-accent px-4 text-[14px] font-semibold text-accent-ink"
        >
          Add an account
        </a>
      </div>
    )
  }

  if (selectedProfile === null) {
    return (
      <div className="py-6">
        <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
          Sending is unavailable
        </h2>
        <p className="mt-2 max-w-md text-[14px] leading-6 text-muted">
          This wallet is not connected to its service yet. Retry, or ask the
          person who set up this wallet to finish connecting it.
        </p>
        <button
          type="button"
          onClick={() => {
            void app.checkConnection()
          }}
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-control-line px-4 text-[14px] font-semibold text-ink hover:bg-surface-muted"
        >
          <Icon name="refresh" size={15} />
          Retry
        </button>
      </div>
    )
  }

  if (submission.result !== null) {
    return (
      <SubmissionResultView
        result={submission.result}
        recipientLabel={draft.recipientName}
        onReset={() => {
          submission.reset()
          draft.clearDraft()
          setFocusAfterReset((value) => value + 1)
        }}
        onSaveRecipient={async (label) => {
          const record = submission.result!.record
          await recipients.create(
            label,
            formatPaymentAddress({
              data: record.recipientData ?? ZERO_ADDRESS_DATA,
              address: record.recipient,
            }),
          )
        }}
      />
    )
  }

  if (draft.prepared !== null) {
    return (
      <PaymentReview
        prepared={draft.prepared}
        recipientLabel={draft.recipientName}
        onBack={() => {
          submission.reset()
          draft.clearPrepared()
          setFocusAfterReset((value) => value + 1)
        }}
        actions={
          <>
            {draft.blockedReason === null ? null : (
              <p className="flex gap-2 rounded-[10px] border border-warning/30 bg-warning-soft px-3.5 py-3 text-[13px] leading-5 text-warning">
                <Icon name="alert" size={15} className="mt-0.5" />
                {draft.blockedReason}
              </p>
            )}
            {submission.error === null ? null : (
              <p
                role="alert"
                className="rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-3 text-[13px] leading-5 text-danger"
              >
                {submission.error}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                void submission.submit(draft.prepared!)
              }}
              disabled={submission.submitting || draft.blockedReason !== null}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[15px] font-semibold text-accent-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="shield" size={16} />
              {submission.submitting
                ? 'Sending…'
                : submission.error === null
                  ? 'Send'
                  : 'Retry send'}
            </button>
          </>
        }
      />
    )
  }

  const available = draft.balance.spendableAmount
  const maxAmount = draft.maxAmount
  const pending = draft.balance.pending.length
  const nodeBlocked =
    nodeConnection === 'unreachable' ||
    nodeConnection === 'incompatible' ||
    nodeConnection === 'quarantined'
  const needsRefresh =
    draft.balance.freshness === 'stale' ||
    draft.balance.componentsKnown !== true ||
    !draft.balance.canPrepare

  async function pasteAddress(): Promise<void> {
    setPasteMessage(null)
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim().length === 0) {
        setPasteMessage('The clipboard is empty.')
        return
      }
      draft.setRecipient(text.trim())
    } catch {
      setPasteMessage(
        'Clipboard access is blocked. Paste with your keyboard instead.',
      )
    }
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
            Send ɛ
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-muted">
            Optional fee. Payments can&rsquo;t be undone.
          </p>
        </div>
      </div>

      <form
        className="mt-6 grid gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void draft.prepare()
        }}
        noValidate
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="send-to"
              className="text-[13px] font-medium text-ink"
            >
              To
            </label>
            {recipients.items.length === 0 ? null : (
              <button
                type="button"
                onClick={() => setManagerOpen(true)}
                className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                Saved names
              </button>
            )}
          </div>
          <div className="relative mt-1.5">
            <input
              ref={recipientRef}
              id="send-to"
              value={draft.recipient}
              onChange={(event) => draft.setRecipient(event.target.value)}
              onBlur={() => {
                if (!draft.normalizeRecipient()) {
                  draft.validateRecipient()
                }
              }}
              className={`${FIELD_CLASS} pr-[9.25rem] pl-3 font-mono text-[13px]`}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={draft.recipientError !== null}
              aria-describedby={
                draft.recipientError === null
                  ? 'send-to-help'
                  : 'send-to-help send-to-error'
              }
              placeholder="Address or saved name"
            />
            <div className="absolute inset-y-1 right-1 flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  void pasteAddress()
                }}
                className="inline-flex min-h-10 items-center rounded-[8px] px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
              >
                Paste
              </button>
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
              >
                <Icon name="qr" size={14} />
                Scan
              </button>
            </div>
          </div>
          <p id="send-to-help" className="mt-1.5 text-[12px] leading-5 text-muted">
            {draft.recipientName === null
              ? 'A 64-character address, a 128-character data-tagged address, or a saved name.'
              : `Sending to ${draft.recipientName}.`}
          </p>
          {draft.recipientError === null ? null : (
            <p
              id="send-to-error"
              role="alert"
              className="mt-1 text-[13px] font-medium text-danger"
            >
              {draft.recipientError}
            </p>
          )}
          {pasteMessage === null ? null : (
            <p role="status" className="mt-1 text-[12px] text-muted">
              {pasteMessage}
            </p>
          )}

          {recipients.items.length === 0 && recent.length === 0 ? null : (
            <div className="mt-3 grid gap-2">
              {recipients.items.length === 0 ? null : (
                <div className="flex flex-wrap gap-1.5">
                  {recipients.items.slice(0, 4).map((record) => (
                    <button
                      key={record.id}
                      type="button"
                      onClick={() =>
                        draft.setRecipient(
                          formatPaymentAddress({
                            data: record.data ?? ZERO_ADDRESS_DATA,
                            address: record.address,
                          }),
                        )
                      }
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-[7px] px-1.5 text-[12px] font-medium text-ink transition-colors hover:bg-surface-muted"
                    >
                      <AddressMark
                        address={record.address}
                        size={18}
                        tone="ink"
                      />
                      {record.label}
                    </button>
                  ))}
                </div>
              )}
              {recent.filter(
                (item) =>
                  !recipients.items.some(
                    (record) => record.address === item.commitment,
                  ),
              ).length === 0 ? null : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] text-muted">Recent</span>
                  {recent
                    .filter(
                      (item) =>
                        !recipients.items.some(
                          (record) => record.address === item.commitment,
                        ),
                    )
                    .slice(0, 3)
                    .map((item) => (
                      <button
                        key={item.address}
                        type="button"
                        onClick={() => draft.setRecipient(item.address)}
                        aria-label={`Use recent recipient ${shortAddress(item.address)}`}
                        className="inline-flex min-h-9 items-center rounded-[7px] px-1.5 font-mono text-[12px] text-muted transition-colors hover:bg-surface-muted hover:text-ink"
                      >
                        {item.short}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="send-amount"
            className="text-[13px] font-medium text-ink"
          >
            Amount
          </label>
          <div className="relative mt-1.5">
            <input
              ref={amountRef}
              id="send-amount"
              value={draft.amount}
              onChange={(event) => draft.setAmount(event.target.value)}
              onBlur={() => draft.validateAmount()}
              className={`${FIELD_CLASS} min-h-14 pr-[6.5rem] pl-3 tabular-nums text-[32px] leading-10 font-medium tracking-[-0.02em]`}
              inputMode={unit === 'micro' ? 'numeric' : 'decimal'}
              autoComplete="off"
              aria-invalid={draft.amountError !== null}
              aria-describedby={
                draft.amountError === null
                  ? 'send-amount-help'
                  : 'send-amount-help send-amount-error'
              }
              placeholder={unit === 'micro' ? '1000000' : '0.00'}
            />
            <div className="absolute inset-y-0 right-2 flex items-center gap-2">
              <span aria-hidden="true" className="text-[20px] text-muted">
                {amountUnitSymbol(unit)}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (maxAmount !== null) {
                    draft.setAmount(formatAmountInput(maxAmount, unit))
                  }
                }}
                disabled={maxAmount === null || maxAmount <= 0n}
                className="inline-flex min-h-9 items-center rounded-[8px] border border-line px-2.5 text-[12px] font-semibold text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                Max
              </button>
            </div>
          </div>
          <p
            id="send-amount-help"
            className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] leading-5 text-muted"
          >
            <span>Available</span>
            {available === null ? (
              draft.balance.freshness === 'loading' ? (
                <span
                  aria-hidden="true"
                  className="skeleton-fade skeleton inline-block h-3.5 w-16 rounded"
                />
              ) : (
                <span>—</span>
              )
            ) : (
              <Amount micro={available} size="small" tone="muted" />
            )}
            <span aria-hidden="true">·</span>
            <span>
              {unit === 'micro' ? 'Whole micro-helm' : 'Up to 6 decimals'}
            </span>
          </p>
          {draft.amountError === null ? null : (
            <p
              id="send-amount-error"
              role="alert"
              className="mt-1 text-[13px] font-medium text-danger"
            >
              {draft.amountError}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="send-fee"
              className="text-[13px] font-medium text-ink"
            >
              Fee
            </label>
            <span className="text-[12px] text-muted">Optional</span>
          </div>
          <div className="relative mt-1.5">
            <input
              ref={feeRef}
              id="send-fee"
              value={draft.fee}
              onChange={(event) => draft.setFee(event.target.value)}
              onBlur={() => draft.validateFee()}
              className={`${FIELD_CLASS} pr-[5.5rem] pl-3 tabular-nums`}
              inputMode={unit === 'micro' ? 'numeric' : 'decimal'}
              autoComplete="off"
              aria-invalid={draft.feeError !== null}
              aria-describedby={
                draft.feeError === null
                  ? 'send-fee-help'
                  : 'send-fee-help send-fee-error'
              }
              placeholder={unit === 'micro' ? '0' : '0.00'}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[14px] text-muted"
            >
              {amountUnitSymbol(unit)}
            </span>
          </div>
          <p
            id="send-fee-help"
            className="mt-1.5 text-[12px] leading-5 text-muted"
          >
            Optional. Goes to the node that mines the payment.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <button
              type="button"
              onClick={() => {
                void draft.applySuggestedFee()
              }}
              disabled={
                draft.feeBusy || !online || nodeBlocked
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-control-line px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon name="refresh" size={13} />
              {draft.feeBusy ? 'Checking fee…' : 'Apply suggested fee'}
            </button>
            {draft.suggestedRateLoading ? (
              <span className="text-[12px] text-muted">
                Loading suggested rate…
              </span>
            ) : draft.suggestedRateError !== null ? (
              <span className="text-[12px] text-warning">
                Suggested rate unavailable.
              </span>
            ) : draft.suggestedRate !== null ? (
              <span className="text-[12px] text-muted">
                {draft.suggestedRate === 0
                  ? 'Node suggests no fee'
                  : `${draft.suggestedRate} per vB`}
              </span>
            ) : null}
            {draft.suggestedFee === null ? null : (
              <span className="text-[12px] text-muted">
                {draft.suggestedFee.vsize.toString()} vB
              </span>
            )}
          </div>
          {draft.notice === null ? null : (
            <p role="status" className="mt-1.5 text-[12px] leading-5 text-muted">
              {draft.notice}
            </p>
          )}
          {draft.feeError === null ? null : (
            <p
              id="send-fee-error"
              role="alert"
              className="mt-1 text-[13px] font-medium text-danger"
            >
              {draft.feeError}
            </p>
          )}
        </div>

        {draft.blockedReason === null ? null : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-warning/30 bg-warning-soft px-3.5 py-3 text-[13px] leading-5 text-warning">
            <span className="flex gap-2">
              <Icon name="alert" size={15} className="mt-0.5" />
              {draft.blockedReason}
            </span>
            {!online || nodeBlocked || needsRefresh ? (
              <button
                type="button"
                onClick={() => {
                  if (nodeBlocked || !online) {
                    void app.checkConnection(selectedProfile)
                  } else if (needsRefresh) {
                    void draft.refreshNode()
                  }
                }}
                disabled={!online || nodeConnection === 'checking'}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-current px-2.5 text-[12px] font-semibold disabled:opacity-50"
              >
                <Icon name="refresh" size={13} />
                {!nodeBlocked && needsRefresh && online ? 'Refresh' : 'Retry'}
              </button>
            ) : null}
          </div>
        )}

        {draft.error === null ? null : (
          <p
            role="alert"
            className="rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-3 text-[13px] leading-5 text-danger"
          >
            {draft.error}
          </p>
        )}

        {pending === 0 ? null : (
          <p className="text-[13px] text-muted">
            {pending} {pending === 1 ? 'payment is' : 'payments are'} pending.{' '}
            <a
              href="#/activity"
              className="font-medium text-ink underline-offset-2 hover:underline"
            >
              View activity
            </a>
          </p>
        )}

        <button
          type="submit"
          disabled={draft.preparing || draft.blockedReason !== null}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[15px] font-semibold text-accent-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {draft.preparing ? 'Preparing…' : 'Review'}
        </button>

        <p className="flex items-center gap-2 text-[12px] text-muted">
          <Icon name="lock" size={13} />
          Signed on this device
        </p>

        {advancedMode ? (
          <details className="rounded-[10px] border border-line bg-surface-muted/40">
            <summary className="min-h-11 cursor-pointer px-3.5 py-3 text-[13px] font-medium">
              Advanced details
            </summary>
            <div className="grid gap-2 border-t border-line px-3.5 py-3 text-[12px]">
              <p>
                <span className="text-muted">Node: </span>
                {selectedProfile.name}
              </p>
              <p className="font-mono break-all text-muted">
                {selectedProfile.baseUrl}
              </p>
              <p>
                <span className="text-muted">Network label: </span>
                {selectedProfile.networkLabel}
              </p>
              <button
                type="button"
                onClick={() => {
                  void draft.refreshNode()
                }}
                disabled={!online || draft.refreshing}
                className="mt-1 inline-flex min-h-10 w-fit items-center gap-1.5 rounded-[8px] border border-control-line px-3 text-[12px] font-medium disabled:opacity-50"
              >
                <Icon name="refresh" size={13} />
                {draft.refreshing ? 'Refreshing…' : 'Refresh balance'}
              </button>
            </div>
          </details>
        ) : null}
      </form>

      <ScanAddressDialog
        open={scanOpen}
        locked={vaultStatus?.locked === true}
        onClose={() => setScanOpen(false)}
        onScanned={(address) => {
          draft.setRecipient(address)
          setPasteMessage(null)
        }}
      />

      <RecipientManagerDialog
        open={managerOpen}
        items={recipients.items}
        error={recipients.error}
        onClose={() => setManagerOpen(false)}
        onRename={async (record, label) => {
          await recipients.update(record, label)
        }}
        onRemove={async (record) => {
          await recipients.remove(record)
        }}
      />
    </div>
  )
}
