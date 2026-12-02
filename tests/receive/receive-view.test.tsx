import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ReceiveView } from '../../src/features/receive/ReceiveView'
import { makeAppContext } from '../app/appFixture'
import { renderWithApp } from '../vault/component-fixtures'

const ADDRESS = '12'.repeat(32)
const ACCOUNT = {
  id: 'account-1',
  name: 'Primary',
  publicKeyHex: '34'.repeat(32),
  address: ADDRESS,
  createdAt: '2026-01-01T00:00:00.000Z',
}
const PROFILE = {
  id: 'dedicated',
  name: 'Dedicated Node',
  baseUrl: 'http://helm-node:3333',
  networkLabel: 'helm-testnet',
  dedicated: true,
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('receive view', () => {
  it('renders the address text and a QR with the same payload', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const { app } = makeAppContext({
      selectedAccountId: ACCOUNT.id,
      selectedAccount: ACCOUNT,
      selectedProfile: PROFILE,
      selectedProfileId: PROFILE.id,
      profiles: [PROFILE],
    })

    renderWithApp(<ReceiveView />, app)

    expect(screen.getByText(ADDRESS)).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: new RegExp(ADDRESS) }),
    ).toBeInTheDocument()
    expect(screen.getByText(/helm-testnet/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copy address' }))
    expect(writeText).toHaveBeenCalledWith(ADDRESS)
    expect(screen.getByText(/Address copied/)).toBeInTheDocument()
  })

  it('shows a copy error without hiding the address', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn(async () => {
          throw new Error('Clipboard blocked')
        }),
      },
      configurable: true,
    })
    const { app } = makeAppContext({
      selectedAccountId: ACCOUNT.id,
      selectedAccount: ACCOUNT,
      profiles: [PROFILE],
      selectedProfile: PROFILE,
      selectedProfileId: PROFILE.id,
    })
    renderWithApp(<ReceiveView />, app)

    await user.click(screen.getByRole('button', { name: 'Copy address' }))
    expect(screen.getByText('Clipboard blocked')).toBeInTheDocument()
    expect(screen.getByText(ADDRESS)).toBeInTheDocument()
  })

  it('prompts for account selection when none exists', () => {
    const { app } = makeAppContext()
    renderWithApp(<ReceiveView />, app)

    expect(
      screen.getByRole('heading', { name: 'No account selected' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage accounts' })).toHaveAttribute(
      'href',
      '#/accounts',
    )
  })
})
