import { useState } from 'react'

import { Button, Card } from '../../app/ui'
import { BackupView } from './BackupView'
import { DeleteVaultDialog, ResetDialog } from './dialogs'

export function VaultSettings() {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  return (
    <div className="grid gap-4">
      <Card>
        <h2 className="text-lg font-semibold">Backup and recovery</h2>
        <div className="mt-3">
          <BackupView />
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Delete or reset</h2>
        <p className="mt-2 text-sm text-muted">
          Delete requires the vault password and removes the encrypted vault,
          public account records, activity, and cached node data. Reset is
          available when the password is forgotten and performs the same local
          removal without revealing secrets.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="danger"
            onClick={() => setDeleteOpen(true)}
          >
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
