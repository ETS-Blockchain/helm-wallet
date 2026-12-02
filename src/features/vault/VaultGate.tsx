import { useState } from 'react'

import type { AccountRecord } from '../../lib/storage/db'
import type { LockReason } from '../../lib/vault/lock'
import { Button, Card, InlineNotice } from '../../app/ui'
import { CreateVaultView } from './CreateVaultView'
import { RestoreView } from './RestoreView'
import type { RestoreMode } from './RestoreView'
import { UnlockView } from './UnlockView'
import { ResetDialog } from './dialogs'

const LOCK_REASONS: Record<LockReason, string> = {
  manual: 'The wallet was locked manually.',
  timeout: 'The wallet locked after fifteen minutes without user activity.',
  remote: 'The wallet was locked in another tab.',
  delete: 'The vault was deleted or reset.',
}

export function VaultGate({
  hasVault,
  lockReason,
}: {
  hasVault: boolean
  lockReason: LockReason | null
}) {
  const [mode, setMode] = useState<RestoreMode | 'create'>('create')
  const [created, setCreated] = useState<AccountRecord | null>(null)
  const [restoredMessage, setRestoredMessage] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)

  if (created !== null || restoredMessage !== null) {
    return (
      <Card className="mx-auto w-full max-w-xl">
        <h1 className="text-2xl font-semibold">
          {created === null ? 'Wallet restored' : 'Wallet created'}
        </h1>
        <p className="mt-3 text-sm text-muted">
          {created === null
            ? restoredMessage
            : 'The first account is encrypted and stored only in this browser.'}
        </p>
        {created === null ? null : (
          <div className="mt-4 rounded-xl border border-line bg-surface-muted p-3">
            <p className="text-sm font-medium">{created.name}</p>
            <p className="mt-1 break-all font-mono text-xs">{created.address}</p>
          </div>
        )}
        <InlineNotice tone="warning" className="mt-4">
          Download an encrypted backup after unlocking and keep it somewhere
          safe. A forgotten password cannot be recovered without that backup.
        </InlineNotice>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => {
              setCreated(null)
              setRestoredMessage(null)
            }}
          >
            Unlock wallet
          </Button>
        </div>
      </Card>
    )
  }

  if (!hasVault) {
    return (
      <Card className="mx-auto w-full max-w-2xl">
        <h1 className="text-2xl font-semibold">Set up Helm Wallet</h1>
        <p className="mt-2 text-sm text-muted">
          Keys are generated and encrypted in this browser. The node never
          receives a private key or password.
        </p>

        <div className="mt-5 flex flex-wrap gap-2" aria-label="Wallet setup mode">
          <Button
            type="button"
            size="sm"
            variant={mode === 'create' ? 'primary' : 'secondary'}
            aria-pressed={mode === 'create'}
            onClick={() => setMode('create')}
          >
            Create new
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === 'backup' ? 'primary' : 'secondary'}
            aria-pressed={mode === 'backup'}
            onClick={() => setMode('backup')}
          >
            Restore backup
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === 'secret' ? 'primary' : 'secondary'}
            aria-pressed={mode === 'secret'}
            onClick={() => setMode('secret')}
          >
            Restore secret
          </Button>
        </div>

        <div className="mt-5">
          {mode === 'create' ? (
            <CreateVaultView onCreated={setCreated} />
          ) : (
            <RestoreView mode={mode} onRestored={setRestoredMessage} />
          )}
        </div>
      </Card>
    )
  }

  return (
    <Card className="mx-auto w-full max-w-xl">
      {lockReason === null ? null : (
        <InlineNotice tone="info" className="mb-4">
          {LOCK_REASONS[lockReason]}
        </InlineNotice>
      )}
      <UnlockView
        onUnlocked={() => undefined}
        onForgotPassword={() => setResetOpen(true)}
      />
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-xs text-muted">
          A forgotten password cannot be recovered. Reset removes this
          browser&apos;s local vault and cache without revealing secrets.
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setResetOpen(true)}
        >
          Reset local wallet
        </Button>
      </div>
      <ResetDialog
        open={resetOpen}
        onClose={() => {
          setResetOpen(false)
          setCreated(null)
          setRestoredMessage(null)
        }}
      />
    </Card>
  )
}
