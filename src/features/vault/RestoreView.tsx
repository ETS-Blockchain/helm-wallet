import { useId, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Button, INPUT_CLASS, InlineNotice } from '../../app/ui'
import { MIN_VAULT_PASSWORD_LENGTH } from '../../lib/vault/crypto'
import { vaultErrorMessage } from './vaultErrorMessage'

const MAX_BACKUP_BYTES = 2_000_000
const RAW_SECRET = /^(?:0x)?[0-9a-f]{64}$/iu

export type RestoreMode = 'backup' | 'secret'

export function RestoreView({
  mode,
  onRestored,
}: {
  mode: RestoreMode
  onRestored: (message: string) => void
}) {
  const { services, refreshAccounts, refreshVaultStatus } = useApp()
  const baseId = useId()
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [name, setName] = useState('Restored account')
  const [secretKeyHex, setSecretKeyHex] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null
    setError(null)
    if (next !== null && next.size > MAX_BACKUP_BYTES) {
      setFile(null)
      setError('The selected backup is larger than the supported vault size.')
      return
    }
    setFile(next)
  }

  async function handleBackupRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    if (file === null) {
      setError('Choose an encrypted vault backup file.')
      return
    }
    setBusy(true)
    try {
      const serialized = await file.text()
      const accounts = await services.vault.restoreBackup({
        serialized,
        password,
      })
      setPassword('')
      await refreshVaultStatus()
      await refreshAccounts()
      onRestored(
        `${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'} restored.`,
      )
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function handleSecretRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    if (name.trim().length === 0) {
      setError('Enter an account name.')
      return
    }
    const normalizedSecret = secretKeyHex
      .trim()
      .replace(/^0x/iu, '')
      .toLowerCase()
    if (!RAW_SECRET.test(normalizedSecret)) {
      setError('Enter exactly 32 bytes of hexadecimal secret key material.')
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
    setBusy(true)
    try {
      await services.vault.importRawSecret({
        name,
        password,
        secretKeyHex: normalizedSecret,
      })
      setSecretKeyHex('')
      setPassword('')
      setConfirmation('')
      await refreshVaultStatus()
      await refreshAccounts()
      onRestored('Raw-secret account restored.')
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'backup') {
    return (
      <form onSubmit={handleBackupRestore} noValidate className="grid gap-4">
        <h2 className="text-xl font-semibold">Restore an encrypted backup</h2>
        <p className="text-sm text-muted">
          Restore is allowed only when this browser has no wallet. The encrypted
          backup requires both the file and its password. There is no separate
          recovery key; a forgotten password cannot be recovered from the
          backup alone. Every derived address is validated before storage.
        </p>

        <div>
          <label htmlFor={`${baseId}-file`} className="text-sm font-medium">
            Backup file
          </label>
          <input
            id={`${baseId}-file`}
            type="file"
            accept=".json,.helm-wallet.json,application/json"
            onChange={handleFileChange}
            className={`${INPUT_CLASS} py-2`}
          />
          <p className="mt-1 text-sm text-muted">
            Expected: a <code>.helm-wallet.json</code> file exported from this
            wallet.
          </p>
        </div>

        <div>
          <label htmlFor={`${baseId}-password`} className="text-sm font-medium">
            Backup password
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

        {error === null ? null : (
          <InlineNotice tone="danger">{error}</InlineNotice>
        )}

        <Button type="submit" disabled={busy || file === null}>
          {busy ? 'Restoring…' : 'Restore wallet'}
        </Button>
      </form>
    )
  }

  return (
    <form onSubmit={handleSecretRestore} noValidate className="grid gap-4">
      <h2 className="text-xl font-semibold">Restore from a raw secret</h2>
      <InlineNotice tone="warning">
        A raw secret is unencrypted key material. Anyone who sees it can take the
        funds. Use this only when you have no encrypted backup.
      </InlineNotice>

      <div>
        <label htmlFor={`${baseId}-name`} className="text-sm font-medium">
          Account name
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
        <label htmlFor={`${baseId}-secret`} className="text-sm font-medium">
          Raw secret key
        </label>
        <div className="flex gap-2">
          <input
            id={`${baseId}-secret`}
            type={showSecret ? 'text' : 'password'}
            value={secretKeyHex}
            onChange={(event) => setSecretKeyHex(event.target.value)}
            className={`${INPUT_CLASS} font-mono`}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${baseId}-secret-help`}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-1"
            onClick={() => setShowSecret((value) => !value)}
            aria-label={showSecret ? 'Hide secret' : 'Show secret'}
          >
            {showSecret ? 'Hide' : 'Show'}
          </Button>
        </div>
        <p id={`${baseId}-secret-help`} className="mt-1 text-sm text-muted">
          Exactly 32 bytes, encoded as 64 hexadecimal characters.
        </p>
      </div>

      <div>
        <label htmlFor={`${baseId}-password`} className="text-sm font-medium">
          New vault password
        </label>
        <input
          id={`${baseId}-password`}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={INPUT_CLASS}
          autoComplete="new-password"
          minLength={MIN_VAULT_PASSWORD_LENGTH}
        />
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
          type="password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          className={INPUT_CLASS}
          autoComplete="new-password"
        />
      </div>

      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}

      <Button type="submit" disabled={busy}>
        {busy ? 'Restoring…' : 'Restore raw secret'}
      </Button>
    </form>
  )
}
