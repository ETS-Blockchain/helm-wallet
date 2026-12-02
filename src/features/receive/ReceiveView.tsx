import { useState } from 'react'

import { useApp } from '../../app/appContext'
import { Button, ButtonLink, Card, InlineNotice } from '../../app/ui'
import { QrCode } from './QrCode'
import { copyAddress } from './copyAddress'

export function ReceiveView() {
  const { selectedAccount, selectedProfile } = useApp()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (selectedAccount === null) {
    return (
      <Card>
        <h2 className="text-lg font-semibold">No account selected</h2>
        <p className="mt-2 text-sm text-muted">
          Create or select an account before sharing an address.
        </p>
        <div className="mt-4">
          <ButtonLink href="#/accounts" size="sm">
            Manage accounts
          </ButtonLink>
        </div>
      </Card>
    )
  }

  async function handleCopy(address: string) {
    setMessage(null)
    setError(null)
    try {
      await copyAddress(address)
      setMessage('Address copied to the clipboard.')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The address could not be copied.',
      )
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <Card>
        <h2 className="text-lg font-semibold">{selectedAccount.name}</h2>
        <p className="mt-1 text-xs text-muted">
          Raw 32-byte address. Share it to receive Helm units.
        </p>
        <p
          data-testid="receive-address"
          className="mt-4 break-all rounded-xl border border-line bg-surface-muted p-3 font-mono text-xs"
        >
          {selectedAccount.address}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => {
              void handleCopy(selectedAccount.address)
            }}
          >
            Copy address
          </Button>
          <ButtonLink href="#/accounts" size="sm" variant="secondary">
            Switch account
          </ButtonLink>
        </div>

        {message === null ? null : (
          <InlineNotice tone="success" className="mt-4">
            {message}
          </InlineNotice>
        )}
        {error === null ? null : (
          <InlineNotice tone="danger" className="mt-4">
            {error}
          </InlineNotice>
        )}

        <div className="mt-4 grid gap-2 text-xs text-muted">
          <p>
            Verify the address with the sender. A node operator can observe the
            addresses you query.
          </p>
          {selectedProfile === null ? null : (
            <p>
              The selected node profile uses the user-assigned label{' '}
              <span className="font-medium text-ink">
                {selectedProfile.networkLabel}
              </span>
              . The Helm API does not prove chain identity.
            </p>
          )}
        </div>
      </Card>

      <Card className="justify-self-center">
        <QrCode
          value={selectedAccount.address}
          label={`QR code for account address ${selectedAccount.address}`}
        />
        <p className="mt-3 max-w-56 text-center text-xs text-muted">
          The QR contains only the raw address. The address text above is always
          available for manual verification.
        </p>
      </Card>
    </div>
  )
}
