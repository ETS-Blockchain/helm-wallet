import { useEffect, useMemo, useRef, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import {
  useAccountBalance,
  type AccountBalance,
} from '../accounts/useAccountBalance'
import { HelmClient } from '../../lib/helm/client'
import { MAX_U64, assertHex } from '../../lib/helm/hex'
import {
  WalletWorkflowError,
  preparePayment,
} from '../../lib/workflows/wallet'
import type { PreparedPayment } from '../../lib/workflows/wallet'

const DECIMAL_U64 = /^(0|[1-9][0-9]*)$/u

export type SendField = 'recipient' | 'amount'

export function sendErrorMessage(error: unknown): string {
  if (error instanceof WalletWorkflowError) {
    switch (error.code) {
      case 'NODE_UNREACHABLE':
        return 'The Helm node could not be reached. Check the profile and try again.'
      case 'NODE_INCOMPATIBLE':
        return 'The Helm node returned an incompatible response.'
      case 'STORAGE_FAILURE':
        return 'The wallet could not read or save cached node data.'
      case 'PREPARATION_DISABLED':
        return 'Refresh node data before preparing another payment.'
      case 'BALANCE_INVALIDATED':
        return 'The balance changed while node data was loading. Review the payment again.'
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
  prepare: () => Promise<void>
  refreshNode: () => Promise<void>
  clearPrepared: () => void
}

export function useSendDraft(app: AppContextValue): SendDraft {
  const {
    services,
    selectedAccount,
    selectedProfile,
    profileVersion,
    online,
    nodeConnection,
    checkConnection,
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

  const currentKey = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}|${recipient}|${amount}`
  const prepared = stored?.key === currentKey ? stored.prepared : null
  const reviewStale = stored !== null && prepared === null
  const blocked =
    nodeConnection === 'unreachable' ||
    nodeConnection === 'incompatible' ||
    nodeConnection === 'checking'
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

  function setRecipient(value: string): void {
    setRecipientValue(value)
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

  async function prepare(): Promise<void> {
    if (services === null || selectedAccount === null || selectedProfile === null) {
      setError('Select an account and a node profile first.')
      return
    }
    if (!online) {
      setError('The browser reports no network connection. Reconnect before preparing a payment.')
      return
    }
    if (blocked) {
      setError('Check the node connection before preparing a payment.')
      return
    }

    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setInvalidField(null)

    let normalizedRecipient: string | null = null
    let nextRecipientError: string | null = null
    try {
      normalizedRecipient = assertHex(recipient, 32, 'recipient')
    } catch {
      nextRecipientError = 'Enter a 64-character hexadecimal recipient address.'
    }

    const normalizedAmount = amount.trim()
    let nextAmountError: string | null = null
    let parsedAmount = 0n
    if (!DECIMAL_U64.test(normalizedAmount)) {
      nextAmountError = 'Enter a positive integer amount.'
    } else {
      parsedAmount = BigInt(normalizedAmount)
      if (parsedAmount <= 0n || parsedAmount > MAX_U64) {
        nextAmountError =
          'Enter a positive integer amount no greater than 18446744073709551615.'
      }
    }

    if (nextRecipientError !== null || nextAmountError !== null) {
      setRecipientError(nextRecipientError)
      setAmountError(nextAmountError)
      setInvalidField(nextRecipientError !== null ? 'recipient' : 'amount')
      setInvalidFocusToken((token) => token + 1)
      return
    }
    if (normalizedRecipient === null) {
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
      setRecipient(normalizedRecipient)
      setAmount(normalizedAmount)
      setStored({
        key: `${selectedAccount.id}|${selectedProfile.id}|${profileVersion}|${normalizedRecipient}|${normalizedAmount}`,
        prepared: next,
      })
      await balance.reload()
      setNotice('Payment prepared. Review the details before signing.')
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
      setError('Select an account and a node profile first.')
      return
    }
    if (!online) {
      setError('The browser reports no network connection. Reconnect before refreshing.')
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
    setNotice('Node data refreshed.')
    await checkConnection(selectedProfile)
  }

  function clearPrepared(): void {
    setStored(null)
    setError(null)
    setNotice(null)
    setRecipientError(null)
    setAmountError(null)
    setInvalidField(null)
  }

  return {
    recipient,
    amount,
    setRecipient,
    setAmount,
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
    prepare,
    refreshNode,
    clearPrepared,
  }
}
