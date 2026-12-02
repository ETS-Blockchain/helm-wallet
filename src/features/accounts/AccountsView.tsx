import { useState } from 'react'
import type { FormEvent } from 'react'

import { useApp } from '../../app/appContext'
import { Badge, Button, Card, InlineNotice } from '../../app/ui'
import {
  clearAccountSecret,
  importAccountRecord,
  newAccountRecord,
} from '../../lib/vault/accounts'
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
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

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

  async function handleRename(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    if (services === null) {
      setActionError('The encrypted wallet storage is not ready yet.')
      return
    }
    const name = renameValue.trim()
    if (name.length === 0) {
      setActionError('Enter an account name.')
      return
    }
    setBusyId(id)
    setActionError(null)
    try {
      await services.vault.renameAccount(id, name)
      await refreshAccounts()
      setRenameId(null)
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
    setBusyId(id)
    setActionError(null)
    try {
      await services.vault.deleteAccount(id)
      await refreshAccounts()
      setDeleteId(null)
    } catch (caught) {
      setActionError(vaultErrorMessage(caught))
    } finally {
      setBusyId(null)
    }
  }

  const revealAccount =
    accounts.find((account) => account.id === revealId) ?? null

  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Independent accounts</h2>
            <p className="mt-1 text-sm text-muted">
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
              Import secret
            </Button>
          </div>
        </div>

        {actionError === null ? null : (
          <InlineNotice tone="danger" className="mt-4">
            {actionError}
          </InlineNotice>
        )}

        {mode === null ? null : (
          <div className="mt-5 rounded-xl border border-line p-4">
            <h3 className="text-sm font-semibold">
              {mode === 'create' ? 'Create a new account' : 'Import an account'}
            </h3>
            <div className="mt-3">
              <AccountForm
                key={mode}
                mode={mode}
                submitLabel={mode === 'create' ? 'Create new account' : 'Import account'}
                onSubmit={handleAdd}
                onCancel={() => setMode(null)}
              />
            </div>
          </div>
        )}

        <div className="mt-5">
          {accounts.length === 0 ? (
            <InlineNotice tone="info">
              No accounts exist yet. Create one or restore a raw secret.
            </InlineNotice>
          ) : (
            <ul className="grid gap-3">
              {accounts.map((account) => {
                const selected = account.id === selectedAccountId
                return (
                  <li
                    key={account.id}
                    className="rounded-xl border border-control-line bg-surface-muted/40 p-3"
                  >
                    <div className="flex flex-wrap items-start gap-3">
                      <label className="flex min-w-0 flex-1 items-start gap-3">
                        <input
                          type="radio"
                          name="selected-account"
                          className="mt-1 size-4 accent-[var(--accent)]"
                          checked={selected}
                          onChange={() => selectAccount(account.id)}
                        />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {account.name}
                            {selected ? <Badge tone="accent">Selected</Badge> : null}
                          </span>
                          <span className="mt-1 block break-all font-mono text-xs text-muted">
                            {account.address}
                          </span>
                        </span>
                      </label>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setRenameId(account.id)
                            setRenameValue(account.name)
                            setActionError(null)
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setRevealId(account.id)}
                        >
                          Reveal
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
                          Delete
                        </Button>
                      </div>
                    </div>

                    {renameId === account.id ? (
                      <form
                        onSubmit={(event) => {
                          void handleRename(event, account.id)
                        }}
                        className="mt-3 flex flex-wrap items-end gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor={`rename-${account.id}`}
                            className="text-xs font-medium"
                          >
                            New account name
                          </label>
                          <input
                            id={`rename-${account.id}`}
                            value={renameValue}
                            onChange={(event) => setRenameValue(event.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-control-line bg-surface px-3 py-2 text-sm"
                            autoComplete="off"
                          />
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
                          onClick={() => setRenameId(null)}
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : null}

                    {deleteId === account.id ? (
                      <InlineNotice tone="warning" className="mt-3">
                        <p>
                          Delete “{account.name}”? Without its backup, the key is
                          unrecoverable.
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
                            {busyId === account.id ? 'Deleting…' : 'Delete account'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </InlineNotice>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Card>

      <RevealSecretDialog
        account={revealAccount}
        open={revealId !== null}
        onClose={() => setRevealId(null)}
      />
    </div>
  )
}
