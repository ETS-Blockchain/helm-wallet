import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Button, InlineNotice } from '../../app/ui'
import { MIN_VAULT_PASSWORD_LENGTH } from '../../lib/vault/crypto'
import {
  clearAccountSecret,
  newAccountRecord,
} from '../../lib/vault/accounts'
import type { AccountRecord } from '../../lib/storage/db'
import { vaultErrorMessage } from './vaultErrorMessage'

const INPUT_CLASS =
  'mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm text-ink'

export function CreateVaultView({
  onCreated,
}: {
  onCreated: (account: AccountRecord) => void
}) {
  const { services, refreshAccounts, refreshVaultStatus } = useApp()
  const baseId = useId()
  const [name, setName] = useState('Account 1')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (name.trim().length === 0) {
      setError('Enter an account name.')
      return
    }
    if (password.length < MIN_VAULT_PASSWORD_LENGTH) {
      setError(
        `Use a password of at least ${MIN_VAULT_PASSWORD_LENGTH} characters.`,
      )
      return
    }
    if (password !== confirmation) {
      setError('The password confirmation does not match.')
      return
    }
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }

    setBusy(true)
    let record: Awaited<ReturnType<typeof newAccountRecord>> | null = null
    try {
      record = await newAccountRecord(name)
      await services.vault.create({ password, account: record })
      const created: AccountRecord = {
        id: record.id,
        name: record.name,
        publicKeyHex: record.publicKeyHex,
        address: record.address,
        createdAt: record.createdAt,
      }
      await refreshVaultStatus()
      await refreshAccounts()
      setPassword('')
      setConfirmation('')
      onCreated(created)
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      if (record !== null) {
        clearAccountSecret(record)
      }
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <h2 className="text-xl font-semibold">Create a new wallet</h2>
      <p className="text-sm text-muted">
        A new independent account is generated in this browser. The password
        encrypts it locally and cannot be recovered.
      </p>

      <div>
        <label htmlFor={`${baseId}-name`} className="text-sm font-medium">
          First account name
        </label>
        <input
          id={`${baseId}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={INPUT_CLASS}
          autoComplete="off"
        />
      </div>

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
            autoComplete="new-password"
            minLength={MIN_VAULT_PASSWORD_LENGTH}
            aria-describedby={`${baseId}-password-help`}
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
        <p id={`${baseId}-password-help`} className="mt-1 text-xs text-muted">
          At least {MIN_VAULT_PASSWORD_LENGTH} characters. There is no password
          recovery.
        </p>
      </div>

      <div>
        <label
          htmlFor={`${baseId}-confirmation`}
          className="text-sm font-medium"
        >
          Confirm password
        </label>
        <input
          id={`${baseId}-confirmation`}
          type={showPassword ? 'text' : 'password'}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          className={INPUT_CLASS}
          autoComplete="new-password"
        />
      </div>

      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}

      <Button type="submit" disabled={busy}>
        {busy ? 'Creating encrypted vault…' : 'Create wallet'}
      </Button>
      <p className="text-xs text-muted">
        The vault is encrypted with PBKDF2-SHA-256 and AES-256-GCM. The node
        never receives the password or private key.
      </p>
    </form>
  )
}
