import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import {
  ZERO_ADDRESS_DATA,
  formatPaymentAddress,
} from '../../lib/helm/address'
import { shortAddress } from '../../lib/helm/units'
import type { RecipientRecord } from '../../lib/storage/db'
import type { RecentRecipient } from './useRecipients'

/**
 * Pick, rename, or remove saved recipients. Names live in the wallet database
 * and are erased with the vault, so this dialog deliberately has no account or
 * node context.
 */
export function RecipientManagerDialog({
  open,
  items,
  loading = false,
  recent = [],
  error,
  onClose,
  onSelect,
  onEnterAddress,
  onRename,
  onRemove,
}: {
  open: boolean
  items: RecipientRecord[]
  loading?: boolean
  recent?: readonly RecentRecipient[]
  error: string | null
  onClose: () => void
  onSelect?: (address: string) => void
  onEnterAddress?: () => void
  onRename: (record: RecipientRecord, label: string) => Promise<void>
  onRemove: (record: RecipientRecord) => Promise<void>
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [pendingRemove, setPendingRemove] = useState<RecipientRecord | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || panelRef.current === null) {
        return
      }
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) {
        return
      }
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKey)
      previousFocusRef.current?.focus()
    }
  }, [onClose, open])

  useEffect(() => {
    if (!open) {
      return
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  if (!open) {
    return null
  }

  async function rename(record: RecipientRecord): Promise<void> {
    if (label.trim().length === 0) {
      setActionError('Enter a name.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await onRename(record, label.trim())
      setEditingId(null)
      setLabel('')
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message.length > 0
          ? caught.message
          : 'The name could not be saved.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function remove(record: RecipientRecord): Promise<void> {
    setBusy(true)
    setActionError(null)
    try {
      await onRemove(record)
      setPendingRemove(null)
    } catch (caught) {
      setActionError(
        caught instanceof Error && caught.message.length > 0
          ? caught.message
          : 'The name could not be removed.',
      )
    } finally {
      setBusy(false)
    }
  }

  function choose(record: RecipientRecord): void {
    onSelect?.(
      formatPaymentAddress({
        data: record.data ?? ZERO_ADDRESS_DATA,
        address: record.address,
      }),
    )
  }

  const unsavedRecent = recent.filter(
    (item) => !items.some((record) => record.address === item.commitment),
  )
  const empty = !loading && items.length === 0 && unsavedRecent.length === 0

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-ink/40 p-0 sm:place-items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="saved-names-title"
        className="pop-in max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[18px] border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:max-h-[calc(100dvh-2rem)] sm:rounded-[16px] sm:pb-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="saved-names-title"
              className="text-[18px] font-semibold tracking-[-0.01em]"
            >
              Saved recipients
            </h2>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              Choose a name to fill the address. Rename or remove saved names
              here.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close saved recipients"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-surface-muted hover:text-ink"
          >
            <Icon name="x" size={17} />
          </button>
        </div>

        {error === null ? null : (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        )}
        {actionError === null ? null : (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {actionError}
          </p>
        )}

        {loading ? (
          <div className="mt-5 grid gap-2" aria-hidden="true">
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-3 py-2">
                <span className="skeleton size-8 rounded-full" />
                <span className="skeleton h-4 w-32 rounded" />
              </div>
            ))}
          </div>
        ) : null}

        {!loading && items.length === 0 && unsavedRecent.length > 0 ? (
          <p className="mt-5 text-[13px] leading-5 text-muted">
            No saved names yet. Recent recipients are below.
          </p>
        ) : null}

        {empty ? (
          <div className="mt-5 py-4">
            <p className="text-[13px] leading-5 text-muted">
              No saved names yet. After a payment, choose “Save this recipient”.
            </p>
            <button
              type="button"
              onClick={() => (onEnterAddress ?? onClose)()}
              className="mt-3 inline-flex min-h-11 items-center rounded-[10px] bg-accent px-4 text-[13px] font-semibold text-accent-ink transition-colors hover:bg-accent/90"
            >
              Enter an address
            </button>
          </div>
        ) : null}

        {items.length === 0 ? null : (
          <ul className="mt-4 divide-y divide-line">
            {items.map((record) => (
              <li key={record.id} className="py-3">
                {editingId === record.id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      void rename(record)
                    }}
                  >
                    <label
                      htmlFor={`recipient-rename-${record.id}`}
                      className="text-[13px] font-medium"
                    >
                      Name for {shortAddress(record.address)}
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        id={`recipient-rename-${record.id}`}
                        value={label}
                        onChange={(event) => setLabel(event.target.value)}
                        autoFocus
                        maxLength={80}
                        className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-control-line bg-surface px-3 text-[16px] focus:border-focus sm:text-[14px]"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex min-h-11 items-center rounded-[10px] bg-accent px-3 text-[13px] font-semibold text-accent-ink disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null)
                          setActionError(null)
                        }}
                        className="inline-flex min-h-11 items-center rounded-[10px] px-2 text-[13px] text-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => choose(record)}
                      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-[9px] px-1 text-left transition-colors hover:bg-surface-muted"
                    >
                      <AddressMark
                        address={record.address}
                        size={32}
                        tone="ink"
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-[14px] font-medium"
                          title={record.label}
                        >
                          {record.label}
                        </span>
                        <span className="block text-[12px] text-muted">
                          {shortAddress(record.address)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Rename ${record.label}`}
                      onClick={() => {
                        setEditingId(record.id)
                        setLabel(record.label)
                        setPendingRemove(null)
                      }}
                      className="grid size-11 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${record.label}`}
                      onClick={() => setPendingRemove(record)}
                      className="grid size-11 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                )}

                {pendingRemove?.id === record.id ? (
                  <div className="mt-2 rounded-[10px] border border-danger/25 bg-danger-soft/50 p-3">
                    <p className="text-[13px] leading-5 text-danger">
                      Remove “{record.label}”? The address stays usable if you
                      enter it again.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void remove(record)
                        }}
                        className="inline-flex min-h-11 items-center rounded-[9px] bg-danger px-3 text-[13px] font-semibold text-danger-ink disabled:opacity-50"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingRemove(null)}
                        className="inline-flex min-h-11 items-center rounded-[9px] px-3 text-[13px] text-muted hover:text-ink"
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {unsavedRecent.length === 0 ? null : (
          <div className="mt-5">
            <p className="text-[12px] font-medium tracking-[0.02em] text-muted">
              Recent
            </p>
            <ul className="mt-1 divide-y divide-line">
              {unsavedRecent.map((item) => (
                <li key={item.address}>
                  <button
                    type="button"
                    onClick={() => onSelect?.(item.address)}
                    aria-label={
                      item.label === null
                        ? `Use recent recipient ${item.short}`
                        : `Use ${item.label}`
                    }
                    className="flex min-h-12 w-full items-center gap-3 rounded-[9px] px-1 text-left transition-colors hover:bg-surface-muted"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-surface-muted text-muted">
                      <Icon name="clock" size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-[14px] font-medium"
                        title={item.label ?? item.short}
                      >
                        {item.label ?? item.short}
                      </span>
                      {item.label === null ? null : (
                        <span className="block text-[12px] text-muted">
                          {item.short}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
