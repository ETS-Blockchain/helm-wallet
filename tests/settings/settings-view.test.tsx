import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { SettingsView } from '../../src/features/settings/SettingsView'
import { makeAppContext } from '../app/appFixture'

const PROFILE = {
  id: 'dedicated',
  name: 'Dedicated Node',
  baseUrl: 'http://helm-node:3333',
  networkLabel: 'helm-testnet',
  dedicated: true,
}

afterEach(() => {
  cleanup()
})

describe('settings view', () => {
  it('composes node, backup, deletion, and security sections', () => {
    const { app } = makeAppContext({
      profiles: [PROFILE],
      dedicatedProfile: PROFILE,
      selectedProfileId: PROFILE.id,
      selectedProfile: PROFILE,
    })
    render(
      <AppContext.Provider value={app}>
        <SettingsView />
      </AppContext.Provider>,
    )

    expect(
      screen.getByRole('heading', { name: 'Node profiles' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Backup and recovery' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Delete or reset' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Security limits' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByText(/malicious node can lie/i).length,
    ).toBeGreaterThan(0)
    expect(screen.getByText(/fifteen minutes/i)).toBeInTheDocument()
  })
})
