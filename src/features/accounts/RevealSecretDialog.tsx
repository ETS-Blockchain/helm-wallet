import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Button, InlineNotice } from '../../app/ui'
import type { AccountRecord } from '../../lib/storage/db'
import { vaultErrorMessage } from '../vault/vaultErrorMessage'
import { DialogShell } from '../vault/dialogs'

export function RevealSecretDialog({
  account,
  open,
  onClose,
}: {
  account: AccountRecord | null
  open: boolean
  onClose: () => void
}) {
  const { services } = useApp()
  const baseId = useId()
  const [password, setPassword] = useState('')
  const [secret, setSecret] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setPassword('')
    setSecret(null)
    setError(null)
    onClose()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (services === null || account === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const value = await services.vault.revealSecret(account.id, password)
      setSecret(value)
      setPassword('')
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogShell
      open={open && account !== null}
      title="Reveal raw secret"
      description="Anyone with this secret can spend the account's funds. Reveal it only on a trusted device and never paste it into a website."
      onClose={close}
    >
      {secret === null ? (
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
              className="mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm"
              autoComplete="current-password"
            />
          </div>
          {error === null ? null : (
            <InlineNotice tone="danger">{error}</InlineNotice>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={busy}>
              {busy ? 'Revealing…' : 'Reveal secret'}
            </Button>
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-4">
          <InlineNotice tone="warning">
            This is unencrypted key material. Close this dialog when you are
            finished.
          </InlineNotice>
          <code
            data-testid="revealed-secret"
            className="break-all rounded-xl border border-danger bg-danger-soft p-3 font-mono text-xs"
          >
            {secret}
          </code>
          <Button type="button" variant="secondary" onClick={close}>
            Hide secret
          </Button>
        </div>
      )}
    </DialogShell>
  )
}
