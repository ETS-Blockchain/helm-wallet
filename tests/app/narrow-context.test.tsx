import 'fake-indexeddb/auto'

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useMemo, useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { Amount } from '../../src/app/Amount'
import {
  ActivityContext,
  AppContextHarness,
  BalancesContext,
  ProfilesContext,
  SessionContext,
  useAppSession,
} from '../../src/app/appContext'
import type {
  ActivityContextValue,
  AppContextValue,
  BalancesContextValue,
  ProfilesContextValue,
  SessionContextValue,
} from '../../src/app/appContext'

function baseValue(): AppContextValue {
  return {
    status: 'ready',
    startupError: null,
    runtimeConfig: null,
    runtimeConfigError: null,
    runtimeConfigLoading: false,
    reloadRuntimeConfig: async () => undefined,
    services: null,
    vaultStatus: { exists: true, locked: false, accountCount: 1 },
    lockReason: null,
    refreshVaultStatus: async () => undefined,
    accounts: [],
    selectedAccountId: 'account-1',
    selectedAccount: null,
    selectAccount: async () => undefined,
    refreshAccounts: async () => undefined,
    profiles: [],
    dedicatedProfile: null,
    selectedProfileId: 'dedicated',
    selectedProfile: null,
    selectProfile: async () => undefined,
    saveProfile: async () => {
      throw new Error('unused')
    },
    deleteProfile: async () => undefined,
    profileVersion: 0,
    nodeConnection: 'ready',
    nodeSyncing: false,
    nodeInfo: null,
    nodeError: null,
    checkConnection: async () => undefined,
    theme: 'system',
    setTheme: () => undefined,
    unit: 'epsilon',
    setUnit: () => undefined,
    advancedMode: false,
    setAdvancedMode: () => undefined,
    online: true,
    balanceVersion: 0,
    recipientsVersion: 0,
    reconciliationReady: true,
    reconciliationError: null,
    retryReconciliation: async () => undefined,
    activityVersion: 0,
    activityError: null,
    recoveredActivityCount: 0,
    reorgWarningIds: [],
    notifyActivityChanged: () => undefined,
    wakeActivityPoller: () => undefined,
    pollActivityNow: async () => undefined,
  } as unknown as AppContextValue
}

let renders = 0

function SessionOnly() {
  const { unit } = useAppSession()
  renders += 1
  return <span data-testid="unit">{unit}</span>
}

/**
 * `balances` changes on every render, and the full `AppContext` is rebuilt too —
 * exactly what the real provider did before the split. A session-only consumer
 * must still not re-render, because it must not subscribe to either of those.
 */
function Harness({ bump }: { bump: number }) {
  const session = useMemo(
    () => baseValue() as unknown as SessionContextValue,
    [],
  )
  const profiles = useMemo(
    () => baseValue() as unknown as ProfilesContextValue,
    [],
  )
  const activity = useMemo(
    () => baseValue() as unknown as ActivityContextValue,
    [],
  )
  const balances = useMemo(
    () =>
      ({
        ...(baseValue() as unknown as BalancesContextValue),
        balanceVersion: bump,
      }) as BalancesContextValue,
    [bump],
  )
  // Rebuilt every render on purpose: this is the value the old implementation
  // handed to every narrow hook, and the failure mode this test must catch.
  const full = baseValue()
  // A stable element: the child can then only re-render if a context it reads
  // changed, which is exactly what this test isolates.
  const child = useMemo(() => <SessionOnly />, [])

  return (
    <AppContextHarness value={full}>
      <SessionContext.Provider value={session}>
        <ProfilesContext.Provider value={profiles}>
          <BalancesContext.Provider value={balances}>
            <ActivityContext.Provider value={activity}>
              {child}
            </ActivityContext.Provider>
          </BalancesContext.Provider>
        </ProfilesContext.Provider>
      </SessionContext.Provider>
    </AppContextHarness>
  )
}

function Driver() {
  const [bump, setBump] = useState(0)
  return (
    <div>
      <button type="button" onClick={() => setBump((value) => value + 1)}>
        bump
      </button>
      <Harness bump={bump} />
    </div>
  )
}

afterEach(() => {
  renders = 0
})

describe('narrow app context', () => {
  it('does not re-render a session-only consumer when balances change', () => {
    render(<Driver />)
    expect(screen.getByTestId('unit')).toBeInTheDocument()
    const baseline = renders

    const bump = screen.getByRole('button', { name: 'bump' })
    fireEvent.click(bump)
    fireEvent.click(bump)
    fireEvent.click(bump)

    expect(renders).toBe(baseline)
  })

  it('keeps Amount rendering the current unit', async () => {
    const session = baseValue() as unknown as SessionContextValue
    render(
      <SessionContext.Provider value={session}>
        <Amount micro="1500000" />
      </SessionContext.Provider>,
    )
    await waitFor(() => expect(screen.getByText(/1\.5/)).toBeInTheDocument())
  })
})
