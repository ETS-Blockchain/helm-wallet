import { useEffect, useMemo, useRef, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import type { RecipientRecord } from '../../lib/storage/db'
import {
  useAccountBalance,
  type AccountBalance,
} from '../accounts/useAccountBalance'
import { HelmClient } from '../../lib/helm/client'
import {
  ZERO_ADDRESS_DATA,
  formatPaymentAddress,
  parsePaymentAddress,
} from '../../lib/helm/address'
import {
  amountUnitSymbol,
  formatAmount,
  formatAmountInput,
  parseAmount,
} from '../../lib/helm/units'
import { applySuggestedFee, type AppliedFee } from '../../lib/workflows/fees'
import {
  WalletWorkflowError,
  preparePayment,
} from '../../lib/workflows/wallet'
import type { PreparedPayment } from '../../lib/workflows/wallet'

export type SendField = 'recipient' | 'amount' | 'fee'

interface ParsedFee {
  ok: true
  micro: bigint
  normalized: string
}

interface FeeError {
  ok: false
  message: string
}

function parseFeeAmount(
  value: string,
  unit: 'helm' | 'micro',
): ParsedFee | FeeError {
  if (value.trim().length === 0) {
    return { ok: true, micro: 0n, normalized: '' }
  }
  const parsed = parseAmount(value, unit)
  if (!parsed.ok) {
    if (parsed.code === 'ZERO') {
      return { ok: true, micro: 0n, normalized: '' }
    }
    return { ok: false, message: parsed.message }
  }
  return { ok: true, micro: parsed.micro, normalized: parsed.normalized }
}

export function sendErrorMessage(error: unknown): string {
  if (error instanceof WalletWorkflowError) {
    switch (error.code) {
      case 'NODE_UNREACHABLE':
        return "Can't reach the wallet service. Retry, then review the payment again."
      case 'NODE_INCOMPATIBLE':
        return 'The wallet service sent an unexpected response. Retry before sending.'
      case 'STORAGE_FAILURE':
        return 'The wallet could not read or save its local data.'
      case 'PREPARATION_DISABLED':
        return 'Refresh the balance before sending.'
      case 'BALANCE_INVALIDATED':
        return 'Your balance changed while loading. Review the payment again.'
      case 'INVALID_PAYMENT':
      case 'PLAN_CHANGED':
      case 'PROFILE_CHANGED':
        return error.message
    }
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message
  }
  return 'The payment could not be prepared.'
}

interface StoredDraft {
  key: string
  prepared: PreparedPayment
}

export interface SendDraft {
  recipient: string
  amount: string
  fee: string
  setRecipient: (value: string) => void
  setAmount: (value: string) => void
  setFee: (value: string) => void
  normalizeRecipient: () => boolean
  validateRecipient: () => boolean
  validateAmount: () => boolean
  validateFee: () => boolean
  maxAmount: bigint | null
  prepared: PreparedPayment | null
  reviewStale: boolean
  preparing: boolean
  refreshing: boolean
  error: string | null
  notice: string | null
  recipientError: string | null
  amountError: string | null
  feeError: string | null
  invalidField: SendField | null
  invalidFocusToken: number
  balance: AccountBalance
  canPrepare: boolean
  blockedReason: string | null
  recipientName: string | null
  suggestedFee: AppliedFee | null
  suggestedRate: number | null
  suggestedRateLoading: boolean
  suggestedRateError: string | null
  feeBusy: boolean
  applySuggestedFee: () => Promise<void>
  prepare: () => Promise<void>
  refreshNode: () => Promise<void>
  clearPrepared: () => void
  clearDraft: () => void
}

function savedLabel(
  saved: readonly RecipientRecord[],
  value: string,
): RecipientRecord | undefined {
  const needle = value.trim().toLowerCase()
  return needle.length === 0
    ? undefined
    : saved.find((record) => record.label.toLowerCase() === needle)
}

function recipientPayload(record: RecipientRecord): string {
  return formatPaymentAddress({
    data: record.data ?? ZERO_ADDRESS_DATA,
    address: record.address,
  })
}

function addressCommitment(value: string): string {
  try {
    return parsePaymentAddress(value, 'recipient').address
  } catch {
    return value
  }
}

export function useSendDraft(
  app: AppContextValue,
  savedRecipients: readonly RecipientRecord[] = [],
): SendDraft {
  const {
    services,
    selectedAccount,
    selectedProfile,
    profileVersion,
    online,
    nodeConnection,
    vaultStatus,
    unit,
  } = app

  const [recipient, setRecipientValue] = useState('')
  const [amount, setAmountValue] = useState('')
  const [fee, setFeeValue] = useState('')
  const [stored, setStored] = useState<StoredDraft | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [recipientError, setRecipientError] = useState<string | null>(null)
  const [amountError, setAmountError] = useState<string | null>(null)
  const [feeError, setFeeError] = useState<string | null>(null)
  const [invalidField, setInvalidField] = useState<SendField | null>(null)
  const [invalidFocusToken, setInvalidFocusToken] = useState(0)
  const [suggestedFee, setSuggestedFee] = useState<AppliedFee | null>(null)
  const [suggestedRate, setSuggestedRate] = useState<number | null>(null)
  const [suggestedRateLoading, setSuggestedRateLoading] = useState(false)
  const [suggestedRateError, setSuggestedRateError] = useState<string | null>(
    null,
  )
  const [feeBusy, setFeeBusy] = useState(false)
  const balance = useAccountBalance(
    selectedAccount,
    selectedProfile,
    profileVersion,
  )

  const accountId = selectedAccount?.id ?? null
  const profileId = selectedProfile?.id ?? null
  const prepareAbort = useRef<AbortController | null>(null)
  const feeAbort = useRef<AbortController | null>(null)
  const identityRef = useRef('')
  identityRef.current = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}`

  useEffect(() => {
    return () => {
      prepareAbort.current?.abort()
      feeAbort.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (vaultStatus?.locked !== true) {
      return
    }
    prepareAbort.current?.abort()
    prepareAbort.current = null
    feeAbort.current?.abort()
    feeAbort.current = null
    setRecipientValue('')
    setAmountValue('')
    setFeeValue('')
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setFeeError(null)
    setInvalidField(null)
  }, [vaultStatus?.locked])

  const blocked =
    nodeConnection === 'unreachable' ||
    nodeConnection === 'incompatible' ||
    nodeConnection === 'quarantined' ||
    nodeConnection === 'checking'

  const currentKey = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}|${recipient}|${amount}|${fee}`
  const prepared = stored?.key === currentKey ? stored.prepared : null
  const reviewStale = stored !== null && prepared === null
  const hasCache = balance.cachedBalance !== undefined
  const spendableBlocked =
    hasCache && balance.componentsKnown !== true
  const spendable =
    hasCache && balance.componentsKnown === true
      ? balance.spendableAmount
      : null
  const maxAmount = useMemo(() => {
    if (spendable === null) {
      return null
    }
    const parsedFee = parseFeeAmount(fee, unit)
    const remaining =
      BigInt(spendable) - (parsedFee.ok ? parsedFee.micro : 0n)
    return remaining > 0n ? remaining : 0n
  }, [fee, spendable, unit])
  const canPrepare = useMemo(
    () =>
      services !== null &&
      selectedAccount !== null &&
      selectedProfile !== null &&
      balance.canPrepare &&
      online &&
      !blocked &&
      !preparing &&
      recipient.trim().length > 0 &&
      amount.trim().length > 0,
    [
      amount,
      balance.canPrepare,
      blocked,
      online,
      preparing,
      recipient,
      selectedAccount,
      selectedProfile,
      services,
    ],
  )

  const blockedReason = useMemo(() => {
    if (selectedAccount === null) {
      return 'Add an account before sending.'
    }
    if (selectedProfile === null) {
      return 'Sending is unavailable until this wallet is connected.'
    }
    if (!online) {
      return "You're offline. Sending is paused until you reconnect."
    }
    if (nodeConnection === 'checking') {
      return 'Checking the connection. Sending returns in a moment.'
    }
    if (nodeConnection === 'unreachable' || nodeConnection === 'incompatible') {
      return "Can't reach the wallet service. Retry before sending."
    }
    if (nodeConnection === 'quarantined') {
      return 'The node requires a reindex. Sending is blocked until it completes.'
    }
    if (balance.freshness === 'stale') {
      return 'Refresh the balance before sending.'
    }
    if (spendableBlocked) {
      return 'Refresh the balance before sending.'
    }
    if (!balance.canPrepare) {
      return 'Waiting for the balance to load before sending.'
    }
    return null
  }, [
    balance.canPrepare,
    balance.freshness,
    nodeConnection,
    online,
    selectedAccount,
    selectedProfile,
    spendableBlocked,
  ])

  function setRecipient(value: string): void {
    const record = savedLabel(savedRecipients, value)
    setRecipientValue(record === undefined ? value : recipientPayload(record))
    setRecipientError(null)
    setInvalidField(null)
    setError(null)
    setSuggestedFee(null)
  }

  function setAmount(value: string): void {
    setAmountValue(value)
    setAmountError(null)
    setInvalidField(null)
    setError(null)
    setSuggestedFee(null)
  }

  function setFee(value: string): void {
    setFeeValue(value)
    setFeeError(null)
    setInvalidField(null)
    setError(null)
    setSuggestedFee(null)
  }

  function normalizeRecipient(): boolean {
    const record = savedLabel(savedRecipients, recipient)
    if (record === undefined) {
      return false
    }
    setRecipientValue(recipientPayload(record))
    setRecipientError(null)
    return true
  }

  function validateRecipient(): boolean {
    const record = savedLabel(savedRecipients, recipient)
    const value = record === undefined ? recipient.trim() : recipientPayload(record)
    if (value.length === 0) {
      setRecipientError('Enter an address or pick a saved name.')
      return false
    }
    try {
      parsePaymentAddress(value, 'recipient')
    } catch {
      setRecipientError(
        'Enter a 64-character address, a 128-character data-tagged address, or pick a saved name.',
      )
      return false
    }
    setRecipientError(null)
    return true
  }

  function validateAmount(): boolean {
    const parsed = parseAmount(amount, unit)
    if (!parsed.ok) {
      setAmountError(parsed.message)
      return false
    }
    const parsedFee = parseFeeAmount(fee, unit)
    if (spendableBlocked) {
      setAmountError('Refresh the balance before sending.')
      return false
    }
    if (spendable !== null) {
      const available = BigInt(spendable)
      const feeMicro = parsedFee.ok ? parsedFee.micro : 0n
      const total = parsed.micro + feeMicro
      if (total > available) {
        const remaining = available > feeMicro ? available - feeMicro : 0n
        setAmountError(
          feeMicro > 0n
            ? `Amount plus fee is more than your balance. Use ${formatAmount(remaining, unit)} ${amountUnitSymbol(unit)} or less.`
            : `Use ${formatAmount(remaining, unit)} ${amountUnitSymbol(unit)} or less. This is more than your balance.`,
        )
        return false
      }
    }
    setAmountError(null)
    return true
  }

  function validateFee(): boolean {
    const parsed = parseFeeAmount(fee, unit)
    if (!parsed.ok) {
      setFeeError(parsed.message)
      return false
    }
    if (spendable !== null && parsed.micro > BigInt(spendable)) {
      setFeeError(
        `Use ${formatAmount(spendable, unit)} ${amountUnitSymbol(unit)} or less for the fee.`,
      )
      return false
    }
    setFeeError(null)
    return true
  }

  useEffect(() => {
    setSuggestedRate(null)
    setSuggestedRateError(null)
    if (
      !online ||
      selectedAccount === null ||
      selectedProfile === null
    ) {
      setSuggestedRateLoading(false)
      return
    }
    const parsed = parseAmount(amount, unit)
    const record = savedLabel(savedRecipients, recipient)
    const recipientValue =
      record === undefined ? recipient.trim() : recipientPayload(record)
    let recipientOk = false
    try {
      parsePaymentAddress(recipientValue, 'recipient')
      recipientOk = true
    } catch {
      recipientOk = false
    }
    if (!parsed.ok || !recipientOk) {
      setSuggestedRateLoading(false)
      return
    }

    let cancelled = false
    setSuggestedRateLoading(true)
    const timer = window.setTimeout(() => {
      void new HelmClient({ nodeUrl: selectedProfile.baseUrl })
        .getFeeEstimate()
        .then((estimate) => {
          if (!cancelled) {
            setSuggestedRate(estimate.suggested_fee_rate)
          }
        })
        .catch((caught: unknown) => {
          if (!cancelled) {
            setSuggestedRateError(sendErrorMessage(caught))
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSuggestedRateLoading(false)
          }
        })
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    amount,
    online,
    recipient,
    savedRecipients,
    selectedAccount,
    selectedProfile,
    unit,
  ])

  async function applyFee(): Promise<void> {
    if (services === null || selectedAccount === null || selectedProfile === null) {
      setError('Select an account and a connection first.')
      return
    }
    if (!online) {
      setError("You're offline. Reconnect before applying a fee.")
      return
    }
    if (!validateRecipient()) {
      setInvalidField('recipient')
      setInvalidFocusToken((token) => token + 1)
      return
    }
    const parsed = parseAmount(amount, unit)
    if (!parsed.ok) {
      setAmountError(parsed.message)
      setInvalidField('amount')
      setInvalidFocusToken((token) => token + 1)
      return
    }

    setFeeBusy(true)
    setError(null)
    setNotice(null)
    setFeeError(null)
    const expectedIdentity = identityRef.current
    const controller = new AbortController()
    feeAbort.current?.abort()
    feeAbort.current = controller
    try {
      if (balance.freshness !== 'fresh' || balance.componentsKnown !== true) {
        const refreshed = await balance.refresh()
        if (refreshed.cache === undefined) {
          setError(
            refreshed.error ??
              'Refresh the balance before applying a suggested fee.',
          )
          return
        }
      }
      if (controller.signal.aborted || identityRef.current !== expectedIdentity) {
        return
      }
      const record = savedLabel(savedRecipients, recipient)
      const recipientValue =
        record === undefined ? recipient.trim() : recipientPayload(record)
      const parsedAddress = parsePaymentAddress(recipientValue, 'recipient')
      const applied = await applySuggestedFee({
        account: selectedAccount,
        nodeProfile: selectedProfile,
        recipient: parsedAddress.address,
        recipientData: parsedAddress.data,
        amount: parsed.micro,
        client: new HelmClient({ nodeUrl: selectedProfile.baseUrl }),
        signal: controller.signal,
      })
      if (controller.signal.aborted || identityRef.current !== expectedIdentity) {
        return
      }
      setSuggestedFee(applied)
      if (applied.fee === 0n || applied.source === 'zero') {
        setFeeValue('')
        setNotice('The node suggests no fee for this payment.')
      } else {
        setFeeValue(formatAmountInput(applied.fee, unit))
        setNotice(
          `Suggested fee applied: ${formatAmount(applied.fee, unit)} ${amountUnitSymbol(unit)} at ${applied.suggestedFeeRate} per vB.`,
        )
      }
    } catch (caught) {
      if (!controller.signal.aborted && identityRef.current === expectedIdentity) {
        setError(sendErrorMessage(caught))
      }
    } finally {
      if (feeAbort.current === controller) {
        feeAbort.current = null
      }
      setFeeBusy(false)
    }
  }

  async function prepare(): Promise<void> {
    if (services === null || selectedAccount === null || selectedProfile === null) {
      setError('Select an account and a connection first.')
      return
    }
    if (!online) {
      setError("You're offline. Reconnect before sending.")
      return
    }
    if (blocked) {
      setError("Can't reach the wallet service. Retry before sending.")
      return
    }

    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setFeeError(null)
    setInvalidField(null)

    const record = savedLabel(savedRecipients, recipient)
    const recipientValue =
      record === undefined ? recipient.trim() : recipientPayload(record)
    let parsedAddress: ReturnType<typeof parsePaymentAddress> | null = null
    let nextRecipientError: string | null = null
    try {
      parsedAddress = parsePaymentAddress(recipientValue, 'recipient')
    } catch {
      nextRecipientError =
        'Enter a 64-character address, a 128-character data-tagged address, or pick a saved name.'
    }

    const parsed = parseAmount(amount, unit)
    let nextAmountError: string | null = null
    let parsedAmount = 0n
    if (!parsed.ok) {
      nextAmountError = parsed.message
    } else {
      parsedAmount = parsed.micro
    }

    const parsedFee = parseFeeAmount(fee, unit)
    let nextFeeError: string | null = null
    let parsedFeeAmount = 0n
    if (!parsedFee.ok) {
      nextFeeError = parsedFee.message
    } else {
      parsedFeeAmount = parsedFee.micro
    }

    if (spendableBlocked) {
      nextAmountError = 'Refresh the balance before sending.'
    } else if (spendable !== null) {
      const available = BigInt(spendable)
      if (parsedFee.ok && parsedFeeAmount > available) {
        nextFeeError = `Use ${formatAmount(available, unit)} ${amountUnitSymbol(unit)} or less for the fee.`
      } else if (parsed.ok && parsedFee.ok) {
        const total = parsedAmount + parsedFeeAmount
        if (total > available) {
          const remaining =
            available > parsedFeeAmount ? available - parsedFeeAmount : 0n
          nextAmountError =
            parsedFeeAmount > 0n
              ? `Amount plus fee is more than your balance. Use ${formatAmount(remaining, unit)} ${amountUnitSymbol(unit)} or less.`
              : `Use ${formatAmount(remaining, unit)} ${amountUnitSymbol(unit)} or less. This is more than your balance.`
        }
      }
    }

    if (
      nextRecipientError !== null ||
      nextAmountError !== null ||
      nextFeeError !== null
    ) {
      setRecipientError(nextRecipientError)
      setAmountError(nextAmountError)
      setFeeError(nextFeeError)
      setInvalidField(
        nextRecipientError !== null
          ? 'recipient'
          : nextAmountError !== null
            ? 'amount'
            : 'fee',
      )
      setInvalidFocusToken((token) => token + 1)
      return
    }
    if (parsedAddress === null || !parsed.ok || !parsedFee.ok) {
      return
    }
    const formattedRecipient = formatPaymentAddress(parsedAddress)

    setPreparing(true)
    prepareAbort.current?.abort()
    const controller = new AbortController()
    prepareAbort.current = controller

    try {
      const next = await preparePayment({
        account: selectedAccount,
        nodeProfile: selectedProfile,
        recipient: parsedAddress.address,
        recipientData: parsedAddress.data,
        amount: parsedAmount,
        fee: parsedFeeAmount,
        client: new HelmClient({ nodeUrl: selectedProfile.baseUrl }),
        cache: services.repos.cache,
        reconciliation: services.repos.reconciliation,
        signal: controller.signal,
      })
      if (controller.signal.aborted) {
        return
      }
      setRecipientValue(formattedRecipient)
      setAmountValue(parsed.normalized)
      setFeeValue(parsedFee.normalized)
      setStored({
        key: `${selectedAccount.id}|${selectedProfile.id}|${profileVersion}|${formattedRecipient}|${parsed.normalized}|${parsedFee.normalized}`,
        prepared: next,
      })
      await balance.reload()
      setNotice('Payment ready to review.')
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(sendErrorMessage(caught))
      }
    } finally {
      if (prepareAbort.current === controller) {
        prepareAbort.current = null
      }
      setPreparing(false)
    }
  }

  async function refreshNode(): Promise<void> {
    if (services === null || selectedAccount === null || selectedProfile === null) {
      setError('Select an account and a connection first.')
      return
    }
    if (!online) {
      setError("You're offline. Reconnect before refreshing.")
      return
    }
    setError(null)
    setNotice(null)
    const result = await balance.refresh()
    if (result.superseded) {
      return
    }
    if (result.cache === undefined) {
      setError(
        result.error ??
          'The balance changed or could not be refreshed. Try again.',
      )
      return
    }
    setNotice('Balance refreshed.')
    await app.checkConnection(selectedProfile)
  }

  function clearPrepared(): void {
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setFeeError(null)
    setInvalidField(null)
  }

  function clearDraft(): void {
    prepareAbort.current?.abort()
    prepareAbort.current = null
    feeAbort.current?.abort()
    feeAbort.current = null
    setRecipientValue('')
    setAmountValue('')
    setFeeValue('')
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setFeeError(null)
    setInvalidField(null)
    setPreparing(false)
  }

  const record = savedLabel(savedRecipients, recipient)
  const resolvedAddress = (
    record === undefined ? recipient.trim() : recipientPayload(record)
  ).toLowerCase()
  const resolvedCommitment =
    record === undefined ? addressCommitment(resolvedAddress) : record.address
  const recipientName =
    savedRecipients.find((item) => item.address === resolvedCommitment)?.label ??
    null

  return {
    recipient,
    amount,
    fee,
    setRecipient,
    setAmount,
    setFee,
    normalizeRecipient,
    validateRecipient,
    validateAmount,
    validateFee,
    maxAmount,
    prepared,
    reviewStale,
    preparing,
    refreshing: balance.refreshing,
    error,
    notice,
    recipientError,
    amountError,
    feeError,
    invalidField,
    invalidFocusToken,
    balance,
    canPrepare,
    blockedReason,
    recipientName,
    suggestedFee,
    suggestedRate,
    suggestedRateLoading,
    suggestedRateError,
    feeBusy,
    applySuggestedFee: applyFee,
    prepare,
    refreshNode,
    clearPrepared,
    clearDraft,
  }
}
