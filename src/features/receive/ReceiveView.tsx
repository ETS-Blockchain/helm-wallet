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
    <div className="mx-auto w-full max-w-[560px]">
      <Card data-testid="receive-card" padding="md">
        <div className="flex flex-wrap items-center gap-3">
          <AddressMark address={selectedAccount.address} size={40} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              Receiving account
            </p>
            <h2 className="truncate text-lg font-semibold tracking-[-0.02em]">
              {selectedAccount.name}
            </h2>
          </div>
          <ButtonLink
            href="#/accounts"
            size="sm"
            variant="ghost"
            aria-label="Switch account"
          >
            Switch
          </ButtonLink>
        </div>

        <div className="mt-4 grid place-items-center rounded-[12px] border border-line bg-white p-2">
          <QrCode
            value={selectedAccount.address}
            label={`QR code for account address ${selectedAccount.address}`}
          />
        </div>

        <div className="mt-4 rounded-[12px] border border-line bg-surface-muted p-3">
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
            className="mt-1.5 select-all font-mono text-[12px] leading-relaxed break-all text-ink sm:text-[13px]"
          >
            {selectedAccount.address}
          </p>
        </div>

        <Button
          type="button"
          className="mt-3 w-full"
          onClick={() => {
            void handleCopy(selectedAccount.address)
          }}
        >
          <Icon name="copy" size={16} />
          Copy address
        </Button>

        {message === null ? null : (
          <InlineNotice tone="success" className="mt-3" live>
            {message}
          </InlineNotice>
        )}
        {error === null ? null : (
          <InlineNotice tone="danger" className="mt-3">
            {error}
          </InlineNotice>
        )}
      </Card>

      <section
        aria-label="Privacy and network"
        className="mt-4 grid gap-2 px-1 text-sm text-muted"
      >
        <p className="flex gap-2">
          <Icon name="shield" size={14} className="mt-0.5" />
          <span>
            Verify the address with the sender. A node operator can observe the
            addresses you query.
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
      </section>
    </div>
  )
}
