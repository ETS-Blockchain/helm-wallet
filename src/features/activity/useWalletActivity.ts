import { useCallback, useEffect, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import type {
  AccountRecord,
  ActivityRecord,
  CachedBalance,
  SettingsRepository,
} from '../../lib/storage/db'
import {
  INCOMING_ACTIVITY_KEY,
  accountAddresses,
} from '../../lib/storage/db'
import {
  collectMempoolActivity,
  type MempoolActivityItem,
  type MempoolNodeEntries,
} from '../../lib/workflows/mempool'

const MAX_OBSERVATIONS = 100

export interface SentActivityItem {
  kind: 'sent'
  id: string
  at: string
  record: ActivityRecord
}

export interface ReceivedActivityItem {
  kind: 'received'
  id: string
  at: string
  accountId: string
  accountName: string
  accountAddress: string
  amount: string
  txHash: string
  outputIndex: number
  current: boolean
}

export type WalletActivityItem =
  | SentActivityItem
  | ReceivedActivityItem
  | MempoolActivityItem

export interface IncomingObservation {
  accountId: string
  accountAddress: string
  txHash: string
  outputIndex: number
  amount: string
  firstSeenAt: string
}

export type IncomingObservationMap = Record<string, IncomingObservation>

export interface WalletActivity {
  items: WalletActivityItem[]
  loading: boolean
  error: string | null
  pendingError: string | null
  retry: () => void
}

export function incomingKey(
  accountId: string,
  txHash: string,
  outputIndex: number,
): string {
  return `${accountId}|${txHash.toLowerCase()}:${outputIndex}`
}

function isObservation(value: unknown): value is IncomingObservation {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.accountId === 'string' &&
    typeof record.accountAddress === 'string' &&
    typeof record.txHash === 'string' &&
    typeof record.outputIndex === 'number' &&
    typeof record.amount === 'string' &&
    typeof record.firstSeenAt === 'string'
  )
}

export async function readIncomingObservations(
  settings: SettingsRepository | undefined,
): Promise<IncomingObservationMap> {
  if (settings === undefined) {
    return {}
  }
  try {
    const value = await settings.get(INCOMING_ACTIVITY_KEY)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return {}
    }
    const observations: IncomingObservationMap = {}
    for (const [key, entry] of Object.entries(value)) {
      if (isObservation(entry)) {
        observations[key] = entry
      }
    }
    return observations
  } catch {
    return {}
  }
}

export interface CollectIncomingOptions {
  caches: readonly CachedBalance[]
  accounts: readonly AccountRecord[]
  /** Transaction hashes submitted by this wallet, so change is not counted as income. */
  sentHashes: ReadonlySet<string>
  stored: IncomingObservationMap
  now: () => number
}

export interface CollectIncomingResult {
  observations: IncomingObservationMap
  currentKeys: Set<string>
}

/**
 * Builds the local received-output ledger. The node exposes current UTXOs, not
 * transaction history, so an output is recorded the first time this wallet sees
 * it and kept after it is spent.
 */
export function collectIncomingObservations({
  caches,
  accounts,
  sentHashes,
  stored,
  now,
}: CollectIncomingOptions): CollectIncomingResult {
  const accountById = new Map(accounts.map((account) => [account.id, account]))
  const observations: IncomingObservationMap = {}
  for (const [key, entry] of Object.entries(stored)) {
    const isOurChange =
      sentHashes.has(entry.txHash) && entry.outputIndex === 1
    if (accountById.has(entry.accountId) && !isOurChange) {
      observations[key] = entry
    }
  }

  const currentKeys = new Set<string>()
  const timestamp = new Date(now()).toISOString()

  for (const cache of caches) {
    const account = accountById.get(cache.accountId)
    if (account === undefined) {
      continue
    }
    const addresses = accountAddresses(account)
    const addressByCommitment = new Map(
      addresses.map((address) => [address.address, address]),
    )
    for (const entry of cache.utxos) {
      const isOurChange =
        sentHashes.has(entry.id.tx_hash) && entry.id.index === 1
      const ownedAddress = addressByCommitment.get(entry.output.commitment)
      if (
        isOurChange ||
        ownedAddress === undefined ||
        entry.output.data !== ownedAddress.data
      ) {
        continue
      }
      const key = incomingKey(
        account.id,
        entry.id.tx_hash,
        entry.id.index,
      )
      currentKeys.add(key)
      const existing = observations[key]
      observations[key] = {
        accountId: account.id,
        accountAddress: ownedAddress.address,
        txHash: entry.id.tx_hash,
        outputIndex: entry.id.index,
        amount: entry.output.amount.toString(),
        firstSeenAt: existing?.firstSeenAt ?? timestamp,
      }
    }
  }

  const ordered = Object.entries(observations)
    .sort((left, right) =>
      right[1].firstSeenAt.localeCompare(left[1].firstSeenAt),
    )
    .slice(0, MAX_OBSERVATIONS)
  const limited: IncomingObservationMap = Object.fromEntries(ordered)

  return {
    observations: limited,
    currentKeys: new Set(
      [...currentKeys].filter((key) => limited[key] !== undefined),
    ),
  }
}

function sentItems(
  records: readonly ActivityRecord[],
  scope: 'selected' | 'all',
  selectedAccountId: string | null,
): SentActivityItem[] {
  return records
    .filter(
      (record) =>
        scope === 'all' || record.accountId === selectedAccountId,
    )
    .map((record) => ({
      kind: 'sent',
      id: `sent|${record.id}`,
      at: record.createdAt,
      record,
    }))
}

function receivedItems(
  observations: IncomingObservationMap,
  currentKeys: ReadonlySet<string>,
  accounts: readonly AccountRecord[],
  scope: 'selected' | 'all',
  selectedAccountId: string | null,
): ReceivedActivityItem[] {
  const accountById = new Map(accounts.map((account) => [account.id, account]))
  return Object.entries(observations)
    .filter(
      ([, entry]) =>
        scope === 'all' || entry.accountId === selectedAccountId,
    )
    .map(([key, entry]) => {
      const account = accountById.get(entry.accountId)
      if (account === undefined) {
        return null
      }
      return {
        kind: 'received' as const,
        id: `received|${key}`,
        at: entry.firstSeenAt,
        accountId: entry.accountId,
        accountName: account.name,
        accountAddress: entry.accountAddress,
        amount: entry.amount,
        txHash: entry.txHash,
        outputIndex: entry.outputIndex,
        current: currentKeys.has(key),
      }
    })
    .filter((item): item is ReceivedActivityItem => item !== null)
}

export function useWalletActivity(
  app: AppContextValue,
  scope: 'selected' | 'all' = 'all',
  cacheRevision: string = '',
): WalletActivity {
  const {
    services,
    accounts,
    selectedAccount,
    activityVersion,
    balanceVersion,
    vaultStatus,
    profiles,
    online,
  } = app
  const [items, setItems] = useState<WalletActivityItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingError, setPendingError] = useState<string | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const retry = useCallback(() => {
    setRetryToken((value) => value + 1)
  }, [])

  const active = services !== null && vaultStatus?.locked !== true

  useEffect(() => {
    if (!active || services === null) {
      return
    }
    let cancelled = false
    const controller = new AbortController()
    const mempoolReader = services.mempool
    const mempoolRequest =
      online &&
      mempoolReader !== undefined &&
      profiles.length > 0 &&
      accounts.length > 0
        ? Promise.all(
            profiles.map(async (profile) => {
              try {
                return {
                  profile,
                  entries: await mempoolReader.read(profile, {
                    signal: controller.signal,
                  }),
                }
              } catch {
                return null
              }
            }),
          )
        : Promise.resolve(null)
    void (async () => {
      setLoading(true)
      try {
        const records = await services.repos.activity.list()
        const caches =
          services.repos.cache === undefined
            ? []
            : await services.repos.cache.list()
        const stored = await readIncomingObservations(
          services.repos.settings,
        )
        const sentHashes = new Set(
          records.map((record) => record.transactionHash.toLowerCase()),
        )
        const { observations, currentKeys } = collectIncomingObservations({
          caches,
          accounts,
          sentHashes,
          stored,
          now: Date.now,
        })
        if (
          services.repos.settings !== undefined &&
          caches.length > 0 &&
          JSON.stringify(observations) !== JSON.stringify(stored)
        ) {
          await services.repos.settings
            .put(INCOMING_ACTIVITY_KEY, observations)
            .catch(() => undefined)
        }

        const mempoolResults = await mempoolRequest
        if (cancelled) {
          return
        }
        let pending: MempoolActivityItem[] = []
        let pendingWarning: string | null = null
        if (mempoolResults !== null) {
          const nodes: MempoolNodeEntries[] = []
          let failed = false
          for (const result of mempoolResults) {
            if (result === null) {
              failed = true
            } else {
              nodes.push(result)
            }
          }
          pending = collectMempoolActivity({
            nodes,
            accounts,
            records,
            now: Date.now(),
          })
          if (failed) {
            pendingWarning =
              'Some pending transactions could not be checked. Refresh to try again.'
          }
        }
        const scopedPending =
          scope === 'all'
            ? pending
            : pending.filter(
                (item) => item.accountId === selectedAccount?.id,
              )

        const merged = [
          ...sentItems(records, scope, selectedAccount?.id ?? null),
          ...receivedItems(
            observations,
            currentKeys,
            accounts,
            scope,
            selectedAccount?.id ?? null,
          ),
          ...scopedPending,
        ].sort(
          (left, right) =>
            right.at.localeCompare(left.at) ||
            left.id.localeCompare(right.id),
        )
        setItems(merged)
        setError(null)
        setPendingError(pendingWarning)
      } catch {
        if (!cancelled) {
          setError('Activity could not be read from this browser.')
          setPendingError(null)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    accounts,
    active,
    activityVersion,
    balanceVersion,
    cacheRevision,
    online,
    profiles,
    scope,
    selectedAccount?.id,
    services,
    retryToken,
  ])

  return {
    items: active ? items : [],
    loading: active ? loading : false,
    error: active ? error : null,
    pendingError: active ? pendingError : null,
    retry,
  }
}
