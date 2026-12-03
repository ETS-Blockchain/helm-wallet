import { useEffect, useMemo, useRef, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import type { RecipientRecord } from '../../lib/storage/db'
import {
  useAccountBalance,
  type AccountBalance,
} from '../accounts/useAccountBalance'
import { HelmClient } from '../../lib/helm/client'
import { assertHex } from '../../lib/helm/hex'
import {
  amountUnitSymbol,
  formatAmount,
  parseAmount,
} from '../../lib/helm/units'
import {
  WalletWorkflowError,
  preparePayment,
} from '../../lib/workflows/wallet'
import type { PreparedPayment } from '../../lib/workflows/wallet'

export type SendField = 'recipient' | 'amount'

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
  setRecipient: (value: string) => void
  setAmount: (value: string) => void
  normalizeRecipient: () => boolean
  validateRecipient: () => boolean
  validateAmount: () => boolean
  prepared: PreparedPayment | null
  reviewStale: boolean
  preparing: boolean
  refreshing: boolean
  error: string | null
  notice: string | null
  recipientError: string | null
  amountError: string | null
  invalidField: SendField | null
  invalidFocusToken: number
  balance: AccountBalance
  canPrepare: boolean
  blockedReason: string | null
  recipientName: string | null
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
  const [stored, setStored] = useState<StoredDraft | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [recipientError, setRecipientError] = useState<string | null>(null)
  const [amountError, setAmountError] = useState<string | null>(null)
  const [invalidField, setInvalidField] = useState<SendField | null>(null)
  const [invalidFocusToken, setInvalidFocusToken] = useState(0)
  const balance = useAccountBalance(
    selectedAccount,
    selectedProfile,
    profileVersion,
  )

  const accountId = selectedAccount?.id ?? null
  const profileId = selectedProfile?.id ?? null
  const prepareAbort = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      prepareAbort.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (vaultStatus?.locked !== true) {
      return
    }
    prepareAbort.current?.abort()
    prepareAbort.current = null
    setRecipientValue('')
    setAmountValue('')
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setInvalidField(null)
  }, [vaultStatus?.locked])

  const blocked =
    nodeConnection === 'unreachable' ||
    nodeConnection === 'incompatible' ||
    nodeConnection === 'checking'

  const currentKey = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}|${recipient}|${amount}`
  const prepared = stored?.key === currentKey ? stored.prepared : null
  const reviewStale = stored !== null && prepared === null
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
    if (balance.freshness === 'stale') {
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
  ])

  function setRecipient(value: string): void {
    const record = savedLabel(savedRecipients, value)
    setRecipientValue(record?.address ?? value)
    setRecipientError(null)
    setInvalidField(null)
    setError(null)
  }

  function setAmount(value: string): void {
    setAmountValue(value)
    setAmountError(null)
    setInvalidField(null)
    setError(null)
  }

  function normalizeRecipient(): boolean {
    const record = savedLabel(savedRecipients, recipient)
    if (record === undefined) {
      return false
    }
    setRecipientValue(record.address)
    setRecipientError(null)
    return true
  }

  function validateRecipient(): boolean {
    const record = savedLabel(savedRecipients, recipient)
    const value = record?.address ?? recipient.trim()
    if (value.length === 0) {
      setRecipientError('Enter an address or pick a saved name.')
      return false
    }
    try {
      assertHex(value, 32, 'recipient')
    } catch {
      setRecipientError('Enter a 64-character address, or pick a saved name.')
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
    if (balance.amount !== null && parsed.micro > BigInt(balance.amount)) {
      setAmountError(
        `Use ${formatAmount(balance.amount, unit)} ${amountUnitSymbol(unit)} or less. This is more than your balance.`,
      )
      return false
    }
    setAmountError(null)
    return true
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
    setInvalidField(null)

    const record = savedLabel(savedRecipients, recipient)
    const recipientValue = record?.address ?? recipient.trim()
    let normalizedRecipient: string | null = null
    let nextRecipientError: string | null = null
    try {
      normalizedRecipient = assertHex(recipientValue, 32, 'recipient')
    } catch {
      nextRecipientError = 'Enter a 64-character address, or pick a saved name.'
    }

    const parsed = parseAmount(amount, unit)
    let nextAmountError: string | null = null
    let parsedAmount = 0n
    if (!parsed.ok) {
      nextAmountError = parsed.message
    } else {
      parsedAmount = parsed.micro
      if (balance.amount !== null && parsedAmount > BigInt(balance.amount)) {
        nextAmountError = `Use ${formatAmount(balance.amount, unit)} ${amountUnitSymbol(unit)} or less. This is more than your balance.`
      }
    }

    if (nextRecipientError !== null || nextAmountError !== null) {
      setRecipientError(nextRecipientError)
      setAmountError(nextAmountError)
      setInvalidField(nextRecipientError !== null ? 'recipient' : 'amount')
      setInvalidFocusToken((token) => token + 1)
      return
    }
    if (normalizedRecipient === null || !parsed.ok) {
      return
    }

    setPreparing(true)
    prepareAbort.current?.abort()
    const controller = new AbortController()
    prepareAbort.current = controller

    try {
      const next = await preparePayment({
        account: selectedAccount,
        nodeProfile: selectedProfile,
        recipient: normalizedRecipient,
        amount: parsedAmount,
        client: new HelmClient({ nodeUrl: selectedProfile.baseUrl }),
        cache: services.repos.cache,
        reconciliation: services.repos.reconciliation,
        signal: controller.signal,
      })
      if (controller.signal.aborted) {
        return
      }
      setRecipientValue(normalizedRecipient)
      setAmountValue(parsed.normalized)
      setStored({
        key: `${selectedAccount.id}|${selectedProfile.id}|${profileVersion}|${normalizedRecipient}|${parsed.normalized}`,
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
    setInvalidField(null)
  }

  function clearDraft(): void {
    prepareAbort.current?.abort()
    prepareAbort.current = null
    setRecipientValue('')
    setAmountValue('')
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setInvalidField(null)
    setPreparing(false)
  }

  const record = savedLabel(savedRecipients, recipient)
  const resolvedAddress = (record?.address ?? recipient.trim()).toLowerCase()
  const recipientName =
    savedRecipients.find((item) => item.address === resolvedAddress)?.label ??
    null

  return {
    recipient,
    amount,
    setRecipient,
    setAmount,
    normalizeRecipient,
    validateRecipient,
    validateAmount,
    prepared,
    reviewStale,
    preparing,
    refreshing: balance.refreshing,
    error,
    notice,
    recipientError,
    amountError,
    invalidField,
    invalidFocusToken,
    balance,
    canPrepare,
    blockedReason,
    recipientName,
    prepare,
    refreshNode,
    clearPrepared,
    clearDraft,
  }
}
