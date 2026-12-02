import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Button, InlineNotice } from '../../app/ui'
import { vaultErrorMessage } from './vaultErrorMessage'

const INPUT_CLASS =
  'mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm text-ink'

export function UnlockView({
  onUnlocked,
  onForgotPassword,
}: {
  onUnlocked: () => void
  onForgotPassword: () => void
}) {
  const { services, refreshAccounts, refreshVaultStatus } = useApp()
  const baseId = useId()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setBusy(true)
    try {
      await services.vault.unlock(password)
      setPassword('')
      await refreshVaultStatus()
      await refreshAccounts()
      onUnlocked()
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <h2 className="text-xl font-semibold">Unlock your wallet</h2>
      <p className="text-sm text-muted">
        Enter the password that encrypts this browser&apos;s vault. The password
        is never sent to a node.
      </p>

      <div>
        <label htmlFor={`${baseId}-password`} className="text-sm font-medium">
          Vault password
        </label>
        <div className="flex gap-2">
          <input
            id={`${baseId}-password`}
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={INPUT_CLASS}
            autoComplete="current-password"
            autoFocus
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-1"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </Button>
        </div>
      </div>

      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || password.length === 0}>
          {busy ? 'Unlocking…' : 'Unlock'}
        </Button>
        <Button type="button" variant="ghost" onClick={onForgotPassword}>
          Forgot password?
        </Button>
      </div>
    </form>
  )
}
