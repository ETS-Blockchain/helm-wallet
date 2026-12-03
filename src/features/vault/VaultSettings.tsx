import { useState } from 'react'

import { Icon } from '../../app/icons'
import { Button, Card } from '../../app/ui'
import { BackupView } from './BackupView'
import { DeleteVaultDialog, ResetDialog } from './dialogs'

export function RecoverySettings() {
  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
          <Icon name="download" size={17} />
        </span>
        <h2 className="text-lg font-semibold tracking-[-0.01em]">
          Recovery and backup
        </h2>
      </div>
      <div className="mt-3">
        <BackupView />
      </div>
    </Card>
  )
}

export function DangerZoneSettings() {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  return (
    <Card
      data-testid="danger-zone"
      className="border-danger/40 bg-danger-soft/25"
    >
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[9px] bg-danger-soft text-danger">
          <Icon name="trash" size={17} />
        </span>
        <h2 className="text-lg font-semibold tracking-[-0.01em]">Danger zone</h2>
      </div>
      <p className="mt-3 text-sm text-muted">
        Delete requires the vault password and removes the encrypted vault,
        public account records, activity, and cached balance data. Reset is
        available when the password is forgotten and performs the same local
        removal without revealing secrets.
      </p>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-danger/25 pt-4">
        <Button
          type="button"
          variant="danger"
          onClick={() => setDeleteOpen(true)}
        >
          <Icon name="trash" size={15} />
          Delete vault
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setResetOpen(true)}
        >
          Reset local wallet
        </Button>
      </div>

      <DeleteVaultDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
      />
      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />
    </Card>
  )
}

/**
 * Compatibility composition for callers that render the vault section as a
 * unit. SettingsView uses the two exports separately so recovery stays first
 * and the danger zone stays last.
 */
export function VaultSettings() {
  return (
    <div className="grid gap-5">
      <RecoverySettings />
      <DangerZoneSettings />
    </div>
  )
}
