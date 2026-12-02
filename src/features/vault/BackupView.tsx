import { useState } from 'react'

import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
import { Button, InlineNotice } from '../../app/ui'
import { vaultErrorMessage } from './vaultErrorMessage'

export function BackupView() {
  const { services } = useApp()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function downloadBackup() {
    setMessage(null)
    setError(null)
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setBusy(true)
    try {
      const serialized = await services.vault.exportBackup()
      if (typeof URL.createObjectURL !== 'function') {
        throw new Error('This browser cannot create a local download.')
      }
      const blob = new Blob([serialized], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'helm-wallet-backup.helm-wallet.json'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setMessage(
        'Encrypted backup downloaded. Keep it offline and remember its password.',
      )
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-base font-semibold">Encrypted backup</h3>
      <p className="text-sm text-muted">
        The backup contains the encrypted vault envelope, not plaintext keys. It
        still needs your password to restore, so store it somewhere safe.
      </p>
      <div>
        <Button
          type="button"
          onClick={() => void downloadBackup()}
          disabled={busy}
        >
          <Icon name="download" size={16} />
          {busy ? 'Preparing backup…' : 'Download encrypted backup'}
        </Button>
      </div>
      {message === null ? null : (
        <InlineNotice tone="success">{message}</InlineNotice>
      )}
      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}
    </div>
  )
}
