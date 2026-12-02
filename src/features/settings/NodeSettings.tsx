import { useState } from 'react'

import { useApp } from '../../app/appContext'
import { Badge, Button, Card, InlineNotice } from '../../app/ui'
import type { NodeProfile } from '../../lib/helm/types'
import { ConnectionStatus } from './ConnectionStatus'
import { NodeProfileForm } from './NodeProfileForm'

export function NodeSettings() {
  const {
    profiles,
    dedicatedProfile,
    selectedProfileId,
    selectedProfile,
    selectProfile,
    saveProfile,
    deleteProfile,
    nodeConnection,
    nodeInfo,
    nodeError,
    checkConnection,
    online,
  } = useApp()

  const [mode, setMode] = useState<'none' | 'add' | 'edit'>('none')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<NodeProfile | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const editingProfile =
    mode === 'edit'
      ? (profiles.find((profile) => profile.id === editingId) ?? null)
      : null

  async function handleSelect(id: string): Promise<void> {
    setActionError(null)
    try {
      await selectProfile(id)
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The node profile could not be selected.',
      )
    }
  }

  async function handleSave(input: {
    name: string
    baseUrl: string
    networkLabel: string
  }): Promise<void> {
    if (mode === 'edit' && editingProfile !== null) {
      await saveProfile({ id: editingProfile.id, ...input })
    } else {
      await saveProfile(input)
    }
    setMode('none')
    setEditingId(null)
    setActionError(null)
  }

  async function handleDelete(): Promise<void> {
    if (pendingDelete === null) {
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await deleteProfile(pendingDelete.id)
      setPendingDelete(null)
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'The node profile could not be deleted.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Node profiles</h2>
          <p className="mt-1 text-sm text-muted">
            Choose the dedicated node or a compatible node you operate. Profiles
            are selected at runtime and never compiled into the frontend.
          </p>
        </div>
        {mode === 'none' ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setMode('add')
              setEditingId(null)
            }}
          >
            Add node profile
          </Button>
        ) : null}
      </div>

      {actionError === null ? null : (
        <InlineNotice tone="danger" className="mt-4">
          {actionError}
        </InlineNotice>
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">Select a node profile</legend>
        {profiles.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No node profile is configured. Add one to prepare payments.
          </p>
        ) : (
          <ul className="mt-2 grid gap-2">
            {profiles.map((profile) => (
              <li
                key={profile.id}
                className="rounded-xl border border-line bg-surface-muted/40 p-3"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <label className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="radio"
                      name="node-profile"
                      className="mt-1 size-4 accent-[var(--accent)]"
                      checked={profile.id === selectedProfileId}
                      onChange={() => {
                        void handleSelect(profile.id)
                      }}
                    />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {profile.name}
                        {profile.dedicated ||
                        profile.id === dedicatedProfile?.id ? (
                          <Badge tone="accent">Built in</Badge>
                        ) : null}
                      </span>
                      <span className="mt-1 block break-all font-mono text-xs text-muted">
                        {profile.baseUrl}
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        Network label: {profile.networkLabel} (user-assigned)
                      </span>
                    </span>
                  </label>

                  {profile.dedicated ||
                  profile.id === dedicatedProfile?.id ? null : (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingId(profile.id)
                          setMode('edit')
                          setActionError(null)
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setPendingDelete(profile)
                          setActionError(null)
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {pendingDelete === null ? null : (
        <InlineNotice tone="warning" className="mt-4">
          <p>
            Delete the node profile “{pendingDelete.name}”? Cached data for this
            profile becomes stale.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() => {
                void handleDelete()
              }}
              disabled={busy}
            >
              {busy ? 'Deleting…' : 'Delete profile'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setPendingDelete(null)}
              disabled={busy}
            >
              Cancel
            </Button>
          </div>
        </InlineNotice>
      )}

      {mode === 'none' ? null : (
        <div className="mt-5 rounded-xl border border-line p-4">
          <h3 className="text-sm font-semibold">
            {mode === 'edit' ? 'Edit node profile' : 'Add node profile'}
          </h3>
          <div className="mt-3">
            <NodeProfileForm
              key={editingProfile?.id ?? 'new'}
              initial={editingProfile ?? undefined}
              submitLabel={mode === 'edit' ? 'Save profile' : 'Add profile'}
              onSubmit={handleSave}
              onCancel={() => {
                setMode('none')
                setEditingId(null)
              }}
            />
          </div>
        </div>
      )}

      <div className="mt-6 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Connection status</h3>
        <p className="mt-1 text-xs text-muted">
          Selected: {selectedProfile?.name ?? 'None'}
        </p>
        <div className="mt-3">
          <ConnectionStatus
            profile={selectedProfile}
            state={nodeConnection}
            info={nodeInfo}
            error={nodeError}
            online={online}
            onCheck={() => {
              void checkConnection()
            }}
          />
        </div>
      </div>

      <p className="mt-4 text-xs text-muted">
        A node operator can observe the addresses you query and the transactions
        you submit. A malicious node can lie about balances and confirmations.
      </p>
    </Card>
  )
}
