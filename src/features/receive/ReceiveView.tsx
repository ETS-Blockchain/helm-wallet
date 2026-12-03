import { useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import { Button, ButtonLink, InlineNotice } from '../../app/ui'
import { QrCode } from './QrCode'
import { copyAddress } from './copyAddress'

export function ReceiveView() {
  const { selectedAccount } = useApp()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (selectedAccount === null) {
    return (
      <div className="py-6">
        <h2 className="text-[24px] font-semibold tracking-[-0.02em]">
          Add an account to receive ɛ
        </h2>
        <p className="mt-2 text-[14px] leading-6 text-muted">
          Accounts are free and stay in this browser.
        </p>
        <ButtonLink href="#/accounts" className="mt-5">
          Add an account
        </ButtonLink>
      </div>
    )
  }

  async function handleCopy(address: string) {
    setMessage(null)
    setError(null)
    try {
      await copyAddress(address)
      setMessage('Address copied.')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The address could not be copied.',
      )
    }
  }

  return (
    <div className="mx-auto w-full max-w-[480px]">
      <div className="flex flex-col items-center text-center">
        <AddressMark address={selectedAccount.address} size={56} tone="ink" />
        <h2 className="mt-3 text-[22px] font-semibold tracking-[-0.02em]">
          Receive ɛ
        </h2>
        <p className="mt-1 max-w-sm text-[13px] leading-5 text-muted">
          Share this address with the person sending to you.
        </p>
      </div>

      <div className="mt-6 grid place-items-center rounded-[14px] border border-line bg-white p-3">
        <QrCode
          value={selectedAccount.address}
          label={`QR code for account address ${selectedAccount.address}`}
        />
      </div>

      <div className="mt-4 rounded-[12px] border border-line bg-surface-muted/50 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] font-medium text-muted">Address</span>
          <span className="text-[12px] text-muted">64 characters</span>
        </div>
        <p
          data-testid="receive-address"
          className="mt-1.5 select-all font-mono text-[13px] leading-6 break-all text-ink"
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

      <p className="mt-5 flex gap-2 px-1 text-[12px] leading-5 text-muted">
        <Icon name="shield" size={14} className="mt-0.5" />
        <span>
          Check the address with the sender before they pay. Only share it with
          people you trust.
        </span>
      </p>
    </div>
  )
}
