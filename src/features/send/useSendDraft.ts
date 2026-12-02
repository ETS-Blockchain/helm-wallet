import { useEffect, useMemo, useRef, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import { HelmClient } from '../../lib/helm/client'
import { MAX_U64, assertHex } from '../../lib/helm/hex'
import type { CachedBalance } from '../../lib/storage/db'
import {
  WalletWorkflowError,
  preparePayment,
  refreshAccount,
} from '../../lib/workflows/wallet'
import type { PreparedPayment } from '../../lib/workflows/wallet'

const DECIMAL_U64 = /^(0|[1-9][0-9]*)$/u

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
  cachedBalance: CachedBalance | undefined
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

  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [stored, setStored] = useState<StoredDraft | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [cached, setCached] = useState<{
    key: string
    record: CachedBalance | undefined
  } | null>(null)

  const accountId = selectedAccount?.id ?? null
  const profileId = selectedProfile?.id ?? null
  const cacheKey = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}`
  const prepareAbort = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      prepareAbort.current?.abort()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (services === null || accountId === null || profileId === null) {
      return
    }
    const key = cacheKey
    void (async () => {
      try {
        const record = await services.repos.cache.get(accountId, profileId)
        if (!cancelled) {
          setCached({ key, record })
        }
      } catch {
        // A missing cache read only hides the balance hint.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [accountId, cacheKey, profileId, services])

  const currentKey = `${accountId ?? ''}|${profileId ?? ''}|${profileVersion}|${recipient}|${amount}`
  const prepared = stored?.key === currentKey ? stored.prepared : null
  const reviewStale = stored !== null && prepared === null
  const cachedBalance = cached?.key === cacheKey ? cached.record : undefined

  const blocked =
    nodeConnection === 'unreachable' ||
    nodeConnection === 'incompatible' ||
    nodeConnection === 'checking'
  const canPrepare = useMemo(
    () =>
      services !== null &&
      selectedAccount !== null &&
      selectedProfile !== null &&
      online &&
      !blocked &&
      !preparing &&
      recipient.trim().length > 0 &&
      amount.trim().length > 0,
    [
      amount,
      blocked,
      online,
      preparing,
      recipient,
      selectedAccount,
      selectedProfile,
      services,
    ],
  )

  async function prepare(): Promise<void> {
    if (services === null || selectedAccount === null || selectedProfile === null) {
      setError('Select an account and a node profile first.')
      return
    }
    if (!online) {
      setError('This browser is offline. Reconnect before preparing a payment.')
      return
    }
    if (blocked) {
      setError('Check the node connection before preparing a payment.')
      return
    }

    let normalizedRecipient: string
    try {
      normalizedRecipient = assertHex(recipient, 32, 'recipient')
    } catch {
      setError('Enter a 64-character hexadecimal recipient address.')
      return
    }

    const normalizedAmount = amount.trim()
    if (!DECIMAL_U64.test(normalizedAmount)) {
      setError('Enter a positive integer amount.')
      return
    }
    const parsedAmount = BigInt(normalizedAmount)
    if (parsedAmount <= 0n || parsedAmount > MAX_U64) {
      setError(
        'Enter a positive integer amount no greater than 18446744073709551615.',
      )
      return
    }

    setError(null)
    setNotice(null)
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
      setCached({
        key: cacheKey,
        record: {
          accountId: selectedAccount.id,
          nodeProfileId: selectedProfile.id,
          amount: next.utxos
            .reduce((sum, entry) => sum + entry.output.amount, 0n)
            .toString(),
          utxos: next.utxos,
          fetchedAt: next.preparedAt,
          stale: false,
        },
      })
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
      setError('This browser is offline. Reconnect before refreshing.')
      return
    }
    setRefreshing(true)
    setError(null)
    setNotice(null)
    try {
      const result = await refreshAccount(selectedAccount, selectedProfile, {
        client: new HelmClient({ nodeUrl: selectedProfile.baseUrl }),
        cache: services.repos.cache,
      })
      setCached({ key: cacheKey, record: result.cache })
      if (!result.ready) {
        setError(sendErrorMessage(result.error))
        return
      }
      setNotice('Node data refreshed.')
      await checkConnection(selectedProfile)
    } catch (caught) {
      setError(sendErrorMessage(caught))
    } finally {
      setRefreshing(false)
    }
  }

  function clearPrepared(): void {
    setStored(null)
    setError(null)
    setNotice(null)
  }

  return {
    recipient,
    amount,
    setRecipient,
    setAmount,
    prepared,
    reviewStale,
    preparing,
    refreshing,
    error,
    notice,
    cachedBalance,
    canPrepare,
    prepare,
    refreshNode,
    clearPrepared,
  }
}
