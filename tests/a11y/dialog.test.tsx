import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { ResetDialog } from '../../src/features/vault/dialogs'
import { makeAppContext } from '../app/appFixture'

afterEach(() => {
  cleanup()
})

function FocusHarness({ app }: { app: ReturnType<typeof makeAppContext>['app'] }) {
  const [open, setOpen] = useState(false)
  return (
    <AppContext.Provider value={app}>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <ResetDialog open={open} onClose={() => setOpen(false)} />
    </AppContext.Provider>
  )
}

describe('dialog keyboard behavior', () => {
  it('focuses the first control and traps Tab inside the dialog', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext()
    render(
      <AppContext.Provider value={app}>
        <ResetDialog open onClose={vi.fn()} />
      </AppContext.Provider>,
    )

    const input = screen.getByLabelText('Type RESET to confirm')
    expect(input).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()

    await user.tab()
    expect(input).toHaveFocus()

    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('restores focus to the previously active element on close', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext()
    render(<FocusHarness app={app} />)

    const trigger = screen.getByRole('button', { name: 'Open dialog' })
    await user.click(trigger)
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
