import { cleanup, screen, within } from '@testing-library/react'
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

function selectedApp() {
  return makeAppContext({
    selectedAccountId: ACCOUNT.id,
    selectedAccount: ACCOUNT,
    selectedProfile: PROFILE,
    selectedProfileId: PROFILE.id,
    profiles: [PROFILE],
  })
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
    const { app } = selectedApp()

    renderWithApp(<ReceiveView />, app)

    const address = screen.getByTestId('receive-address')
    expect(address).toHaveTextContent(ADDRESS)
    expect(address).toHaveClass('select-all')
    expect(
      screen.getByRole('img', { name: new RegExp(ADDRESS) }),
    ).toBeInTheDocument()
    expect(screen.getByText(/helm-testnet/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copy address' }))
    expect(writeText).toHaveBeenCalledWith(ADDRESS)
    expect(screen.getByText(/Address copied/)).toBeInTheDocument()
  })

  it('keeps identity, QR, address, and copy in one card with explanations after the action', () => {
    const { app } = selectedApp()
    renderWithApp(<ReceiveView />, app)

    const card = screen.getByTestId('receive-card')
    expect(within(card).getByText(ACCOUNT.name)).toBeInTheDocument()
    expect(
      within(card).getByRole('img', { name: new RegExp(ADDRESS) }),
    ).toBeInTheDocument()
    expect(within(card).getByTestId('receive-address')).toHaveTextContent(
      ADDRESS,
    )
    const copy = within(card).getByRole('button', { name: 'Copy address' })
    expect(
      within(card).queryByText(/Verify the address with the sender/),
    ).toBeNull()

    const explanations = screen.getByRole('region', {
      name: 'Privacy and network',
    })
    expect(explanations).toHaveTextContent('Verify the address with the sender')
    expect(explanations).toHaveTextContent('helm-testnet')
    expect(explanations).toHaveTextContent('does not prove chain identity')
    expect(
      copy.compareDocumentPosition(explanations) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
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
    const { app } = selectedApp()
    renderWithApp(<ReceiveView />, app)

    await user.click(screen.getByRole('button', { name: 'Copy address' }))
    expect(screen.getByText('Clipboard blocked')).toBeInTheDocument()
    expect(screen.getByTestId('receive-address')).toHaveTextContent(ADDRESS)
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
