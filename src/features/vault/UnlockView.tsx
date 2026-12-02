import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
import { Button, INPUT_CLASS, InlineNotice } from '../../app/ui'
import { vaultErrorMessage } from './vaultErrorMessage'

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
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-[11px] border border-line bg-surface-muted text-accent">
          <Icon name="lock" size={19} />
        </span>
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">
            Unlock your wallet
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Enter the password that encrypts this browser&apos;s vault.
          </p>
        </div>
      </div>

      <p className="text-sm text-muted">
        The password is never sent to a node. It is used locally to decrypt your
        keys for this session only.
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
            <Icon name={showPassword ? 'eye-off' : 'eye'} size={15} />
            <span className="sr-only">{showPassword ? 'Hide' : 'Show'}</span>
          </Button>
        </div>
      </div>

      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || password.length === 0}>
          <Icon name="lock" size={15} />
          {busy ? 'Unlocking…' : 'Unlock'}
        </Button>
        <Button type="button" variant="ghost" onClick={onForgotPassword}>
          Forgot password?
        </Button>
      </div>
    </form>
  )
}
