import { useCallback, useEffect, useState } from 'react'

import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
import { Button, InlineNotice } from '../../app/ui'
import type { Hex32 } from '../../lib/helm/types'
import {
  acknowledgeBackupRevision,
  checkBackupReminder,
  type BackupReminderStatus,
} from './backupReminder'
import { vaultErrorMessage } from './vaultErrorMessage'

export function BackupView() {
  const { services } = useApp()
  const [status, setStatus] = useState<BackupReminderStatus | null>(null)
  const [exportedRevision, setExportedRevision] = useState<Hex32 | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [acknowledging, setAcknowledging] = useState(false)

  const refreshReminder = useCallback(async () => {
    if (services === null) {
      return
    }
    try {
      setStatus(
        await checkBackupReminder(services.repos.settings, services.vault),
      )
    } catch {
      // Reminder state is best-effort; the download action reports its own errors.
    }
  }, [services])

  useEffect(() => {
    void refreshReminder()
  }, [refreshReminder])

  useEffect(() => {
    if (services === null) {
      return
    }
    return services.sync.subscribe((syncMessage) => {
      if (
        syncMessage.type === 'accounts' ||
        syncMessage.type === 'deleted' ||
        syncMessage.type === 'sync'
      ) {
        void refreshReminder()
      }
    })
  }, [refreshReminder, services])

  async function downloadBackup() {
    setMessage(null)
    setError(null)
    if (services === null) {
      setError('The encrypted wallet storage is not ready yet.')
      return
    }
    setBusy(true)
    try {
      const { serialized, revision } =
        await services.vault.exportBackupWithRevision()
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
      setExportedRevision(revision)
      setMessage(
        'Encrypted backup download started. This only confirms the browser started the download; it does not prove the file was stored safely. Keep the file and its password somewhere safe.',
      )
      await refreshReminder()
    } catch (caught) {
      setExportedRevision(null)
      setError(vaultErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function acknowledgeBackup() {
    if (services === null || exportedRevision === null) {
      return
    }
    setMessage(null)
    setError(null)
    setAcknowledging(true)
    try {
      const result = await acknowledgeBackupRevision(
        services.repos.settings,
        services.vault,
        exportedRevision,
      )
      setExportedRevision(null)
      if (!result.acknowledged) {
        setError(
          'The vault changed after you downloaded this backup. Download a fresh backup before confirming that you saved it.',
        )
      } else {
        setMessage(
          'Backup acknowledged for this vault revision. The reminder returns if the vault changes.',
        )
      }
      await refreshReminder()
    } catch (caught) {
      setError(vaultErrorMessage(caught))
    } finally {
      setAcknowledging(false)
    }
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-base font-semibold">Encrypted backup</h3>
      <p className="text-sm text-muted">
        The backup contains the encrypted vault envelope, not plaintext keys.
        The encrypted backup requires both the file and its password. There is
        no separate recovery key; a forgotten password cannot be recovered from
        the backup alone.
      </p>
      {status?.active === true ? (
        <InlineNotice tone="warning">
          Backup reminder: this vault has not been saved since it last changed.
        </InlineNotice>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={() => void downloadBackup()}
          disabled={busy || acknowledging}
        >
          <Icon name="download" size={16} />
          {busy ? 'Preparing backup…' : 'Download encrypted backup'}
        </Button>
        {exportedRevision === null ? null : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => void acknowledgeBackup()}
            disabled={busy || acknowledging}
          >
            <Icon name="check" size={16} />
            {acknowledging ? 'Saving acknowledgment…' : 'I saved this backup'}
          </Button>
        )}
      </div>
      {message === null ? null : (
        <InlineNotice tone="success" live>
          {message}
        </InlineNotice>
      )}
      {error === null ? null : <InlineNotice tone="danger">{error}</InlineNotice>}
    </div>
  )
}
