import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import { Badge, Button, Card, INPUT_CLASS, InlineNotice } from '../../app/ui'
import { formatPaymentAddress } from '../../lib/helm/address'
import {
  clearAccountSecret,
  importAccountRecord,
  newAccountRecord,
} from '../../lib/vault/accounts'
import { accountAddresses } from '../../lib/storage/db'
import { vaultErrorMessage } from '../vault/vaultErrorMessage'
import { AccountForm } from './AccountForm'
import type { AccountFormInput } from './AccountForm'
import { RevealSecretDialog } from './RevealSecretDialog'

export function AccountsView() {
  const {
    accounts,
    selectedAccountId,
    selectAccount,
    refreshAccounts,
    services,
  } = useApp()

  const [mode, setMode] = useState<'create' | 'import' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [managementId, setManagementId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const managementRefs = useRef(new Map<string, HTMLButtonElement>())
  const renameInputRef = useRef<HTMLInputElement>(null)
  const sectionHeadingRef = useRef<HTMLHeadingElement>(null)
  const focusTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (renameId !== null) {
      renameInputRef.current?.focus()
    }
  }, [renameId])

  /**
   * Dialog and confirmation cleanup runs during the same commit that removes
   * them. Deferring one tick lets focus land on the disclosure trigger rather
   * than the inert element that opened the dialog.
   */
  function focusLater(target: () => HTMLElement | null | undefined) {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current)
    }
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null
      target()?.focus()
    }, 0)
  }

  function focusManagement(id: string) {
    focusLater(() => managementRefs.current.get(id))
  }

  async function handleAdd(input: AccountFormInput): Promise<void> {
    if (services === null || mode === null) {
      throw new Error('The encrypted wallet storage is not ready yet.')
    }
    const record =
      mode === 'create'
        ? await newAccountRecord(input.name)
        : await importAccountRecord(input.name, input.secretKeyHex ?? '')
    try {
      await services.vault.addAccount(record)
      await refreshAccounts()
      selectAccount(record.id)
      setMode(null)
      setActionError(null)
    } finally {
      clearAccountSecret(record)
    }
  }

  async function handleAddAddress(id: string) {
    if (services === null) {
      setActionError('The encrypted wallet storage is not ready yet.')
      return
    }
    setBusyId(id)
    setActionError(null)
    try {
      await services.vault.addAccountAddress(id)
      await refreshAccounts()
      focusManagement(id)
    } catch (caught) {
      setActionError(vaultErrorMessage(caught))
    } finally {
      setBusyId(null)
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    if (services === null) {
      setActionError('The encrypted wallet storage is not ready yet.')
      return
    }
    const name = renameValue.trim()
    if (name.length === 0) {
      setRenameError('Enter an account name.')
      renameInputRef.current?.focus()
      return
    }
    setBusyId(id)
    setActionError(null)
    setRenameError(null)
    try {
      await services.vault.renameAccount(id, name)
      await refreshAccounts()
      setRenameId(null)
      focusManagement(id)
    } catch (caught) {
      setActionError(vaultErrorMessage(caught))
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(id: string) {
    if (services === null) {
      setActionError('The encrypted wallet storage is not ready yet.')
      return
    }
    const nextAccount = accounts.find((account) => account.id !== id)
    setBusyId(id)
    setActionError(null)
    try {
      await services.vault.deleteAccount(id)
      await refreshAccounts()
      setDeleteId(null)
      if (nextAccount === undefined) {
        focusLater(() => sectionHeadingRef.current)
      } else {
        focusManagement(nextAccount.id)
      }
    } catch (caught) {
      setActionError(vaultErrorMessage(caught))
    } finally {
      setBusyId(null)
    }
  }

  function closeReveal(id: string) {
    setRevealId(null)
    focusManagement(id)
  }

  const revealAccount =
    accounts.find((account) => account.id === revealId) ?? null

  return (
    <div className="grid gap-5">
      <Card padding="none">
        <div className="flex flex-wrap items-start justify-between gap-3 p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
                <Icon name="wallet" size={17} />
              </span>
              <h2
                ref={sectionHeadingRef}
                tabIndex={-1}
                className="text-lg font-semibold tracking-[-0.01em] outline-none"
              >
                Independent accounts
              </h2>
            </div>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Every account has its own locally generated key. Selecting an
              account changes the receive address and payment source.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={mode === 'create' ? 'primary' : 'secondary'}
              aria-pressed={mode === 'create'}
              onClick={() => {
                setMode(mode === 'create' ? null : 'create')
                setActionError(null)
              }}
            >
              <Icon name="plus" size={15} />
              Create account
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'import' ? 'primary' : 'secondary'}
              aria-pressed={mode === 'import'}
              onClick={() => {
                setMode(mode === 'import' ? null : 'import')
                setActionError(null)
              }}
            >
              <Icon name="download" size={15} />
              Import secret
            </Button>
          </div>
        </div>

        {actionError === null ? null : (
          <div className="px-5 pb-5">
            <InlineNotice tone="danger">{actionError}</InlineNotice>
          </div>
        )}

        {mode === null ? null : (
          <div className="px-5 pb-5">
            <div className="rounded-[12px] border border-line bg-surface-muted/40 p-4">
              <h3 className="text-sm font-semibold">
                {mode === 'create'
                  ? 'Create a new account'
                  : 'Import an account'}
              </h3>
              <div className="mt-3">
                <AccountForm
                  key={mode}
                  mode={mode}
                  submitLabel={
                    mode === 'create' ? 'Create new account' : 'Import account'
                  }
                  onSubmit={handleAdd}
                  onCancel={() => setMode(null)}
                />
              </div>
            </div>
          </div>
        )}

        {accounts.length === 0 ? (
          <div className="border-t border-line p-5">
            <InlineNotice tone="info">
              No accounts exist yet. Create one or restore a raw secret.
            </InlineNotice>
          </div>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {accounts.map((account) => {
              const selected = account.id === selectedAccountId
              const managementOpen = managementId === account.id
              const managementPanelId = `account-management-${account.id}`
              const renameErrorId = `rename-error-${account.id}`
              const addresses = accountAddresses(account)
              return (
                <li key={account.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
                    <label className="flex min-h-11 min-w-0 flex-1 items-start gap-3">
                      <input
                        type="radio"
                        name="selected-account"
                        className="mt-3 size-5 accent-[var(--accent)]"
                        checked={selected}
                        onChange={() => selectAccount(account.id)}
                      />
                      <AddressMark address={account.address} size={40} />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {account.name}
                          {selected ? (
                            <Badge tone="accent" dot>
                              Selected
                            </Badge>
                          ) : null}
                        </span>
                        <span className="mt-1 block font-mono text-xs break-all text-muted">
                          {addresses.map((address, index) => (
                            <span key={address.id} className="block">
                              <span className="text-muted">
                                {index === 0
                                  ? 'Primary'
                                  : `Address ${index + 1}`}
                                :{' '}
                              </span>
                              {formatPaymentAddress(address)}
                            </span>
                          ))}
                        </span>
                      </span>
                    </label>

                    <div className="flex flex-wrap gap-2 sm:ml-auto sm:justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRenameId(account.id)
                          setRenameValue(account.name)
                          setRenameError(null)
                          setActionError(null)
                        }}
                      >
                        <Icon name="pencil" size={14} />
                        Rename
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        ref={(node) => {
                          if (node === null) {
                            managementRefs.current.delete(account.id)
                          } else {
                            managementRefs.current.set(account.id, node)
                          }
                        }}
                        aria-expanded={managementOpen}
                        aria-controls={managementPanelId}
                        aria-label={`Account management for ${account.name}`}
                        onClick={() => {
                          setManagementId(managementOpen ? null : account.id)
                          setDeleteId(null)
                          setActionError(null)
                        }}
                      >
                        <Icon name="settings" size={14} />
                        Account management
                      </Button>
                    </div>
                  </div>

                  <div
                    id={managementPanelId}
                    hidden={!managementOpen}
                    className="mt-4 rounded-[12px] border border-line bg-surface-muted/40 p-4"
                  >
                    <p className="text-sm text-muted">
                      Manage the private key, derived addresses, and removal for
                      “{account.name}”. Every address shares the same key and
                      balance. These actions are separate from everyday
                      selection and renaming.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === account.id}
                        onClick={() => {
                          void handleAddAddress(account.id)
                        }}
                      >
                        <Icon name="plus" size={14} />
                        {busyId === account.id ? 'Adding…' : 'New address'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRevealId(account.id)
                          setActionError(null)
                        }}
                      >
                        <Icon name="eye" size={14} />
                        Show private key
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setDeleteId(account.id)
                          setActionError(null)
                        }}
                      >
                        <Icon name="trash" size={14} />
                        Remove account
                      </Button>
                    </div>

                    {deleteId === account.id ? (
                      <InlineNotice tone="warning" className="mt-3" live>
                        <p>
                          Remove “{account.name}”? Without a backup file and its
                          password, this account&apos;s key is unrecoverable.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={busyId === account.id}
                            onClick={() => {
                              void handleDelete(account.id)
                            }}
                          >
                            {busyId === account.id
                              ? 'Removing…'
                              : 'Remove account permanently'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={busyId === account.id}
                            onClick={() => {
                              setDeleteId(null)
                              focusManagement(account.id)
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </InlineNotice>
                    ) : null}
                  </div>

                  {renameId === account.id ? (
                    <form
                      onSubmit={(event) => {
                        void handleRename(event, account.id)
                      }}
                      className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4"
                    >
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={`rename-${account.id}`}
                          className="text-sm font-medium"
                        >
                          New account name
                        </label>
                        <input
                          id={`rename-${account.id}`}
                          ref={renameInputRef}
                          value={renameValue}
                          onChange={(event) => {
                            setRenameValue(event.target.value)
                            setRenameError(null)
                          }}
                          className={INPUT_CLASS}
                          autoComplete="off"
                          aria-invalid={renameError !== null}
                          aria-describedby={
                            renameError === null ? undefined : renameErrorId
                          }
                        />
                        {renameError === null ? null : (
                          <p
                            id={renameErrorId}
                            className="mt-1 text-sm text-danger"
                          >
                            {renameError}
                          </p>
                        )}
                      </div>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={busyId === account.id}
                      >
                        {busyId === account.id ? 'Saving…' : 'Save name'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRenameId(null)
                          setRenameError(null)
                          focusManagement(account.id)
                        }}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <RevealSecretDialog
        account={revealAccount}
        open={revealId !== null}
        onClose={() => {
          if (revealId !== null) {
            closeReveal(revealId)
          }
        }}
      />
    </div>
  )
}
