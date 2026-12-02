import { useState } from 'react'

import { Icon } from '../../app/icons'
import { Button, Card } from '../../app/ui'
import { BackupView } from './BackupView'
import { DeleteVaultDialog, ResetDialog } from './dialogs'

export function VaultSettings() {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  return (
    <div className="grid gap-5">
      <Card>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
            <Icon name="download" size={17} />
          </span>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">
            Backup and recovery
          </h2>
        </div>
        <div className="mt-3">
          <BackupView />
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] bg-danger-soft text-danger">
            <Icon name="trash" size={17} />
          </span>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">
            Delete or reset
          </h2>
        </div>
        <p className="mt-3 text-sm text-muted">
          Delete requires the vault password and removes the encrypted vault,
          public account records, activity, and cached node data. Reset is
          available when the password is forgotten and performs the same local
          removal without revealing secrets.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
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
      </Card>

      <DeleteVaultDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
      />
      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />
    </div>
  )
}
