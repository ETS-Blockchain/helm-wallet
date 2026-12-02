import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { VaultGate } from '../../src/features/vault/VaultGate'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

const PASSWORD = 'correct horse battery'

afterEach(() => {
  cleanup()
})

describe('vault gate', () => {
  it('switches between create, backup, and raw-secret setup', async () => {
    const user = userEvent.setup()
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(<VaultGate hasVault={false} lockReason={null} />, app)

    expect(
      screen.getByRole('heading', { name: 'Set up Helm Wallet' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Create a new wallet' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Restore backup' }))
    expect(
      screen.getByRole('heading', { name: 'Restore an encrypted backup' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Restore secret' }))
    expect(
      screen.getByRole('heading', { name: 'Restore from a raw secret' }),
    ).toBeInTheDocument()
  })

  it('shows the created address, backup warning, and then unlock', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    const view = renderWithApp(
      <VaultGate hasVault={false} lockReason={null} />,
      app,
    )

    await user.type(screen.getByLabelText('Vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Wallet created' }),
      ).toBeInTheDocument(),
    )
    expect(screen.getByText(/^[0-9a-f]{64}$/)).toBeInTheDocument()
    expect(
      screen.getByText(/Download an encrypted backup/i),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Unlock wallet' }))
    view.rerender(
      <AppContext.Provider value={app}>
        <VaultGate hasVault lockReason={null} />
      </AppContext.Provider>,
    )
    expect(
      screen.getByRole('heading', { name: 'Unlock your wallet' }),
    ).toBeInTheDocument()
  })

  it('shows lock reason and the reset path for a locked vault', async () => {
    const user = userEvent.setup()
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(<VaultGate hasVault lockReason="timeout" />, app)

    expect(
      screen.getByText(/locked after fifteen minutes/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Unlock your wallet' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset local wallet' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Reset local wallet')
  })
})
