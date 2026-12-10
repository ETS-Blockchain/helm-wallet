import { useCallback, useEffect, useMemo, useState } from 'react'

import type { AppContextValue } from '../../app/appContext'
import type { RecipientRecord } from '../../lib/storage/db'
import {
  ZERO_ADDRESS_DATA,
  formatPaymentAddress,
} from '../../lib/helm/address'
import { shortAddress } from '../../lib/helm/units'

export interface RecentRecipient {
  /** Full payment payload, including data for data-tagged addresses. */
  address: string
  /** Address commitment used to match saved recipients. */
  commitment: string
  label: string | null
  short: string
}

export interface RecipientsController {
  items: RecipientRecord[]
  loading: boolean
  error: string | null
  create: (label: string, address: string) => Promise<RecipientRecord>
  update: (record: RecipientRecord, label: string) => Promise<RecipientRecord>
  remove: (record: RecipientRecord) => Promise<void>
  byAddress: (address: string) => RecipientRecord | undefined
  byLabel: (label: string) => RecipientRecord | undefined
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : fallback
}

export function useRecipients(app: AppContextValue): RecipientsController {
  const { services, recipientsVersion, vaultStatus } = app
  const [items, setItems] = useState<RecipientRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const active = services !== null && vaultStatus?.locked !== true

  useEffect(() => {
    let cancelled = false
    if (services === null || !active) {
      return
    }
    void (async () => {
      setLoading(true)
      try {
        const list = await services.repos.recipients.list()
        if (!cancelled) {
          setItems((current) =>
            list.length === 0 && current.length === 0 ? current : list,
          )
          setError(null)
        }
      } catch (caught) {
        if (!cancelled) {
          setError(errorMessage(caught, 'Saved names could not be loaded.'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [active, recipientsVersion, services])

  const publish = useCallback(() => {
    services?.sync.post({ type: 'recipients', at: Date.now() })
  }, [services])

  const create = useCallback(
    async (label: string, address: string) => {
      if (services === null) {
        throw new Error('The wallet is not ready yet.')
      }
      const record = await services.repos.recipients.create({ label, address })
      setItems((current) => [record, ...current])
      setError(null)
      publish()
      return record
    },
    [publish, services],
  )

  const update = useCallback(
    async (record: RecipientRecord, label: string) => {
      if (services === null) {
        throw new Error('The wallet is not ready yet.')
      }
      const next = await services.repos.recipients.update(
        record.id,
        record.revision,
        {
          label,
          address: formatPaymentAddress({
            data: record.data ?? ZERO_ADDRESS_DATA,
            address: record.address,
          }),
        },
      )
      setItems((current) =>
        current.map((item) => (item.id === next.id ? next : item)),
      )
      setError(null)
      publish()
      return next
    },
    [publish, services],
  )

  const remove = useCallback(
    async (record: RecipientRecord) => {
      if (services === null) {
        throw new Error('The wallet is not ready yet.')
      }
      await services.repos.recipients.remove(record.id, record.revision)
      setItems((current) => current.filter((item) => item.id !== record.id))
      setError(null)
      publish()
    },
    [publish, services],
  )

  const visibleItems = useMemo(() => (active ? items : []), [active, items])

  const byAddress = useCallback(
    (address: string) =>
      visibleItems.find((item) => item.address === address.toLowerCase()),
    [visibleItems],
  )

  const byLabel = useCallback(
    (label: string) => {
      const needle = label.trim().toLowerCase()
      return needle.length === 0
        ? undefined
        : visibleItems.find((item) => item.label.toLowerCase() === needle)
    },
    [visibleItems],
  )

  return {
    items: visibleItems,
    loading: active ? loading : false,
    error,
    create,
    update,
    remove,
    byAddress,
    byLabel,
  }
}

export function useRecentRecipients(
  app: AppContextValue,
  saved: RecipientRecord[],
): RecentRecipient[] {
  const { services, selectedAccount, activityVersion, vaultStatus } = app
  const [records, setRecords] = useState<RecentRecipient[]>([])
  const active =
    services !== null &&
    selectedAccount !== null &&
    vaultStatus?.locked !== true

  useEffect(() => {
    let cancelled = false
    if (
      services === null ||
      selectedAccount === null ||
      !active
    ) {
      return
    }
    void services.repos.activity
      .list()
      .then((list) => {
        if (cancelled) {
          return
        }
        const seen = new Set<string>()
        const recent: RecentRecipient[] = []
        for (const record of [...list].sort((left, right) =>
          right.createdAt.localeCompare(left.createdAt),
        )) {
          const paymentAddress = formatPaymentAddress({
            data: record.recipientData ?? ZERO_ADDRESS_DATA,
            address: record.recipient,
          })
          if (
            record.accountId !== selectedAccount.id ||
            seen.has(paymentAddress)
          ) {
            continue
          }
          seen.add(paymentAddress)
          recent.push({
            address: paymentAddress,
            commitment: record.recipient,
            label:
              saved.find((item) => item.address === record.recipient)?.label ??
              null,
            short: shortAddress(paymentAddress),
          })
          if (recent.length >= 4) {
            break
          }
        }
        setRecords(recent)
      })
      .catch(() => {
        if (!cancelled) {
          setRecords([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [active, activityVersion, saved, selectedAccount, services])

  return useMemo(() => (active ? records : []), [active, records])
}
