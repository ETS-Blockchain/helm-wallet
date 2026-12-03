import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import { shortAddress } from '../../lib/helm/units'
import type { RecipientRecord } from '../../lib/storage/db'

/**
 * Rename and remove saved recipients. Names live in the wallet database and
 * are erased with the vault, so this dialog deliberately has no account or
 * node context.
 */
export function RecipientManagerDialog({
  open,
  items,
  error,
  onClose,
  onRename,
  onRemove,
}: {
  open: boolean
  items: RecipientRecord[]
  error: string | null
  onClose: () => void
  onRename: (record: RecipientRecord, label: string) => Promise<void>
  onRemove: (record: RecipientRecord) => Promise<void>
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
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
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKey)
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
        role="dialog"
        aria-modal="true"
        aria-labelledby="saved-names-title"
        className="pop-in max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-[18px] border border-line bg-surface p-5 shadow-lift sm:rounded-[16px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="saved-names-title"
              className="text-[18px] font-semibold tracking-[-0.01em]"
            >
              Saved names
            </h2>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              Rename or remove recipients. Names are stored in this wallet and
              erased with it.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close saved names"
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

        {items.length === 0 ? (
          <p className="mt-5 rounded-[10px] border border-dashed border-line px-3.5 py-4 text-[13px] leading-5 text-muted">
            No names yet. After a payment, choose “Save this recipient”.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-t border-line">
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
                        className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-control-line bg-surface px-3 text-[14px] focus:border-focus"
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
                  <div className="flex items-center gap-3">
                    <AddressMark address={record.address} size={32} tone="ink" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">
                        {record.label}
                      </p>
                      <p className="text-[12px] text-muted">
                        {shortAddress(record.address)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Rename ${record.label}`}
                      onClick={() => {
                        setEditingId(record.id)
                        setLabel(record.label)
                        setPendingRemove(null)
                      }}
                      className="grid size-10 place-items-center rounded-[9px] text-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <Icon name="pencil" size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${record.label}`}
                      onClick={() => setPendingRemove(record)}
                      className="grid size-10 place-items-center rounded-[9px] text-muted hover:bg-danger-soft hover:text-danger"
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
                        className="inline-flex min-h-10 items-center rounded-[9px] bg-danger px-3 text-[13px] font-semibold text-danger-ink disabled:opacity-50"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingRemove(null)}
                        className="inline-flex min-h-10 items-center rounded-[9px] px-3 text-[13px] text-muted hover:text-ink"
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
      </div>
    </div>,
    document.body,
  )
}
