import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { Button, InlineNotice } from '../../app/ui'

const INPUT_CLASS =
  'mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm text-ink'

const RAW_SECRET = /^(?:0x)?[0-9a-f]{64}$/iu

export interface AccountFormInput {
  name: string
  secretKeyHex?: string
}

export function AccountForm({
  mode,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'import'
  submitLabel: string
  onSubmit: (input: AccountFormInput) => Promise<void>
  onCancel: () => void
}) {
  const baseId = useId()
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (name.trim().length === 0) {
      setError('Enter an account name.')
      return
    }

    let normalizedSecret: string | undefined
    if (mode === 'import') {
      normalizedSecret = secret.trim().replace(/^0x/iu, '').toLowerCase()
      if (!RAW_SECRET.test(normalizedSecret)) {
        setError('Enter exactly 32 bytes of hexadecimal secret key material.')
        return
      }
    }

    setBusy(true)
    try {
      await onSubmit({ name: name.trim(), secretKeyHex: normalizedSecret })
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The account could not be saved.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      {mode === 'import' ? (
        <InlineNotice tone="warning">
          A raw secret is unencrypted key material. It is imported locally and
          encrypted with your vault password, but anyone who sees it can take
          the funds.
        </InlineNotice>
      ) : null}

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
          placeholder={mode === 'create' ? 'Savings' : 'Imported account'}
        />
      </div>

      {mode === 'import' ? (
        <div>
          <label htmlFor={`${baseId}-secret`} className="text-sm font-medium">
            Raw secret key
          </label>
          <div className="flex gap-2">
            <input
              id={`${baseId}-secret`}
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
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
          <p id={`${baseId}-secret-help`} className="mt-1 text-xs text-muted">
            Exactly 32 bytes, encoded as 64 hexadecimal characters.
          </p>
        </div>
      ) : null}

      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
