import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { useApp } from '../../app/appContext'
import { Button, INPUT_CLASS, InlineNotice } from '../../app/ui'
import { vaultErrorMessage } from './vaultErrorMessage'

export function DialogShell({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
}) {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) {
      return
    }

    previouslyFocused.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    const focusable = (): HTMLElement[] => {
      const panel = panelRef.current
      if (panel === null) {
        return []
      }
      return Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
    }

    const initial = focusable()[0] ?? panelRef.current
    initial?.focus()

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') {
        return
      }
      const items = focusable()
      const panel = panelRef.current
      if (items.length === 0 || panel === null) {
        event.preventDefault()
        panel?.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const outside = !(active instanceof Node) || !panel.contains(active)
      if (event.shiftKey) {
        if (outside || active === first) {
          event.preventDefault()
          last?.focus()
        }
        return
      }
      if (outside || active === last) {
        event.preventDefault()
        first?.focus()
      }
    }

    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
      previouslyFocused.current?.focus()
    }
  }, [open])

  if (!open) {
    return null
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4"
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
        aria-labelledby={titleId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        tabIndex={-1}
        className="max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[18px] border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:max-h-[calc(100dvh-2rem)] sm:rounded-[14px] sm:p-6 sm:pb-6"
      >
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        {description === undefined ? null : (
          <p id={descriptionId} className="mt-2 text-sm text-muted">
            {description}
          </p>
        )}
        <div className="mt-4">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function DeleteVaultDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { services, refreshAccounts, refreshVaultStatus } = useApp()
  const baseId = useId()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      await services.vault.deleteVault({ password, confirmation })
      setPassword('')
      setConfirmation('')
      await refreshVaultStatus()
      await refreshAccounts()
      onClose()
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogShell
      open={open}
      title="Delete this vault"
      description="Delete removes the encrypted vault, account metadata, activity, and cached balance data from this browser. Without the backup file and its password, the keys are unrecoverable."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="grid gap-4">
        <div>
          <label htmlFor={`${baseId}-password`} className="text-sm font-medium">
            Vault password
          </label>
          <input
            id={`${baseId}-password`}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={INPUT_CLASS}
            autoComplete="current-password"
          />
        </div>
        <div>
          <label
            htmlFor={`${baseId}-confirmation`}
            className="text-sm font-medium"
          >
            Type DELETE to confirm
          </label>
          <input
            id={`${baseId}-confirmation`}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={INPUT_CLASS}
            autoComplete="off"
          />
        </div>
        {error === null ? null : (
          <InlineNotice tone="danger">{error}</InlineNotice>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            variant="danger"
            disabled={busy || confirmation !== 'DELETE'}
          >
            {busy ? 'Deleting…' : 'Delete vault'}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}

export function ResetDialog({
  open,
  onClose,
  onReset,
}: {
  open: boolean
  onClose: () => void
  onReset?: () => void
}) {
  const { services, refreshAccounts, refreshVaultStatus } = useApp()
  const baseId = useId()
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      await services.vault.resetVault({ confirmation })
      setConfirmation('')
      await refreshVaultStatus()
      await refreshAccounts()
      onReset?.()
      onClose()
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogShell
      open={open}
      title="Reset local wallet"
      description="Reset removes the encrypted vault and cached state without needing the password. It cannot recover keys without the backup file and its password."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} noValidate className="grid gap-4">
        <div>
          <label
            htmlFor={`${baseId}-confirmation`}
            className="text-sm font-medium"
          >
            Type RESET to confirm
          </label>
          <input
            id={`${baseId}-confirmation`}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={INPUT_CLASS}
            autoComplete="off"
          />
        </div>
        {error === null ? null : (
          <InlineNotice tone="danger">{error}</InlineNotice>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            variant="danger"
            disabled={busy || confirmation !== 'RESET'}
          >
            {busy ? 'Resetting…' : 'Reset local wallet'}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </DialogShell>
  )
}
