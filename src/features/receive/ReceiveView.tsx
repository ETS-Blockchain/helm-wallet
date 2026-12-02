import { useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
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
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:items-start">
      <Card padding="lg">
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.7fr)] 2xl:gap-8">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <AddressMark address={selectedAccount.address} size={44} />
              <div className="min-w-0">
                <h2 className="truncate text-xl font-semibold tracking-[-0.02em]">
                  {selectedAccount.name}
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Raw 32-byte address · share it to receive Helm units
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-[12px] border border-line bg-surface-muted p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                  Address
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Icon name="key" size={13} />
                  32 bytes
                </span>
              </div>
              <p
                data-testid="receive-address"
                className="mt-2 font-mono text-[12px] leading-relaxed break-all text-ink sm:text-[13px]"
              >
                {selectedAccount.address}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => {
                  void handleCopy(selectedAccount.address)
                }}
              >
                <Icon name="copy" size={16} />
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
          </div>

          <div className="grid content-start gap-3 border-t border-line pt-4 text-xs text-muted 2xl:border-t-0 2xl:border-l 2xl:pt-0 2xl:pl-8">
            <p className="flex gap-2">
              <Icon name="shield" size={14} className="mt-0.5" />
              <span>
                Verify the address with the sender. A node operator can observe
                the addresses you query.
              </span>
            </p>
            {selectedProfile === null ? null : (
              <p className="flex gap-2">
                <Icon name="node" size={14} className="mt-0.5" />
                <span>
                  The selected node profile uses the user-assigned label{' '}
                  <span className="font-medium text-ink">
                    {selectedProfile.networkLabel}
                  </span>
                  . The Helm API does not prove chain identity.
                </span>
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card className="justify-self-center" padding="lg">
        <div className="flex items-center gap-2">
          <Icon name="qr" size={16} className="text-accent" />
          <h2 className="text-sm font-semibold">Scan to receive</h2>
        </div>
        <div className="mt-4 grid place-items-center rounded-[12px] border border-line bg-white p-3">
          <QrCode
            value={selectedAccount.address}
            label={`QR code for account address ${selectedAccount.address}`}
          />
        </div>
        <p className="mt-3 max-w-56 text-center text-xs text-muted">
          The QR contains only the raw address. The address text is always
          available for manual verification.
        </p>
      </Card>
    </div>
  )
}
