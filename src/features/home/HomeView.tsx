import { useEffect, useId, useState } from 'react'

import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { formatUnits } from '../../app/format'
import { Icon } from '../../app/icons'
import { Badge, Button, ButtonLink, Card, InlineNotice } from '../../app/ui'
import { useAccountBalance } from '../accounts/useAccountBalance'
import type {
  AccountBalance,
  PendingPaymentCaveat,
} from '../accounts/useAccountBalance'
import { checkBackupReminder } from '../vault/backupReminder'

const CONNECTION_LABEL = {
  idle: 'Not checked',
  checking: 'Checking…',
  ready: 'Ready',
  unreachable: 'Unreachable',
  incompatible: 'Incompatible',
} as const

const CONNECTION_TONE = {
  idle: 'neutral',
  checking: 'neutral',
  ready: 'success',
  unreachable: 'danger',
  incompatible: 'warning',
} as const

const PENDING_LABEL: Record<PendingPaymentCaveat['status'], string> = {
  submitting: 'Submitting',
  submitted: 'Submitted, awaiting confirmation',
  submission_unknown: 'Outcome unknown — may have been accepted',
}

const REFRESH_TIME = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

function refreshTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : `${REFRESH_TIME.format(date)} UTC`
}

function shortAddress(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-8)}`
}

interface BalancePresentation {
  label: string
  detail: string
  tone: 'neutral' | 'success' | 'warning' | 'danger'
}

function balancePresentation(
  balance: AccountBalance,
  hasProfile: boolean,
): BalancePresentation {
  if (!hasProfile) {
    return {
      label: 'No node',
      detail:
        'Select a node profile to read this account’s node-reported balance.',
      tone: 'neutral',
    }
  }
  switch (balance.freshness) {
    case 'loading':
      return {
        label: 'Loading',
        detail: 'Reading the selected node. No cached amount is shown yet.',
        tone: 'neutral',
      }
    case 'fresh':
      return {
        label: 'Fresh',
        detail: 'The node reported this total for the selected account.',
        tone: 'success',
      }
    case 'stale':
      return {
        label: 'Stale',
        detail:
          'Showing the last successful node-reported balance. Refresh before relying on it.',
        tone: 'warning',
      }
    default:
      return {
        label: 'Unknown',
        detail:
          'No successful balance read yet. Unknown is not zero; refresh to load the balance.',
        tone: 'neutral',
      }
  }
}

function balanceAmount(balance: AccountBalance): string {
  if (balance.amount !== null) {
    return `${formatUnits(balance.amount)} units`
  }
  return balance.freshness === 'loading' ? 'Loading…' : 'Unknown'
}

function VaultSummary({
  label,
  accounts,
}: {
  label: string
  accounts: number
}) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      <div>
        <dt className="text-xs text-muted">Vault state</dt>
        <dd className="mt-0.5 font-medium">{label}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Accounts</dt>
        <dd className="mt-0.5 font-medium tabular">{accounts}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Encryption</dt>
        <dd className="mt-0.5 font-medium">AES-256-GCM</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Auto-lock</dt>
        <dd className="mt-0.5 font-medium">15 minutes</dd>
      </div>
    </dl>
  )
}

export function HomeView() {
  const {
    services,
    vaultStatus,
    selectedAccount,
    selectedAccountId,
    accounts,
    selectAccount,
    runtimeConfigLoading,
    online,
    selectedProfile,
    profileVersion,
    nodeConnection,
    nodeInfo,
    nodeError,
    checkConnection,
    reconciliationError,
    retryReconciliation,
  } = useApp()

  const balance = useAccountBalance(
    selectedAccount,
    selectedProfile,
    profileVersion,
  )
  const [backupReminderActive, setBackupReminderActive] = useState(false)
  const [technicalOpen, setTechnicalOpen] = useState(false)
  const technicalId = useId()

  useEffect(() => {
    if (services === null || vaultStatus?.locked === true) {
      return
    }
    let cancelled = false
    const refreshReminder = async () => {
      try {
        const status = await checkBackupReminder(
          services.repos.settings,
          services.vault,
        )
        if (!cancelled) {
          setBackupReminderActive(status.active)
        }
      } catch {
        if (!cancelled) {
          setBackupReminderActive(false)
        }
      }
    }
    void refreshReminder()
    const unsubscribe = services.sync.subscribe((message) => {
      if (
        message.type === 'accounts' ||
        message.type === 'deleted' ||
        message.type === 'sync'
      ) {
        void refreshReminder()
      }
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [accounts.length, services, vaultStatus?.locked])

  const created = vaultStatus?.exists === true
  const vaultLabel = !created
    ? 'Not created'
    : vaultStatus.locked
      ? 'Locked'
      : 'Unlocked'
  const peers =
    nodeInfo === null ? 'Not loaded' : nodeInfo.peers.length.toString()
  const tipHeight =
    nodeInfo === null ? 'Not loaded' : nodeInfo.tip_height.toString()

  const account = selectedAccount
  const showBackupReminder =
    backupReminderActive &&
    services !== null &&
    vaultStatus?.locked !== true
  const presentation = balancePresentation(balance, selectedProfile !== null)
  const canRefresh =
    online &&
    account !== null &&
    selectedProfile !== null &&
    !balance.refreshing

  return (
    <div className="grid gap-5 2xl:gap-6">
      <section className="plate-in relative overflow-hidden rounded-[16px] border border-panel-deep/50 bg-panel-deep p-5 text-on-deep shadow-lift sm:p-6 lg:p-7">
        <div
          aria-hidden="true"
          className="plate-lines pointer-events-none absolute inset-0"
        />
        <div className="relative grid gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <label
                htmlFor="home-account"
                className="text-[11px] font-semibold tracking-[0.16em] text-on-deep-muted uppercase"
              >
                Account
              </label>
              {accounts.length === 0 ? (
                <p className="mt-1.5 text-sm text-on-deep-muted">
                  No accounts exist yet.
                </p>
              ) : (
                <select
                  id="home-account"
                  value={selectedAccountId ?? ''}
                  onChange={(event) =>
                    selectAccount(event.target.value || null)
                  }
                  className="mt-1.5 min-h-11 w-full max-w-sm rounded-[10px] border border-on-deep/25 bg-panel-deep px-3 py-2 text-base font-medium text-on-deep focus:border-accent-line"
                >
                  {selectedAccountId === null ? (
                    <option value="">Select an account</option>
                  ) : null}
                  {accounts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-on-deep/15 px-2.5 py-1 text-[11px] font-medium text-on-deep-muted">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-accent-line"
              />
              {account === null ? 'None selected' : 'Selected account'}
            </span>
          </div>

          {account === null ? (
            <div>
              <h2 className="text-2xl font-semibold tracking-[-0.02em]">
                No account selected
              </h2>
              <p className="mt-2 max-w-md text-sm text-on-deep-muted">
                Create an independent key or select an existing account to see
                its node-reported balance and to send and receive Helm units.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <ButtonLink href="#/accounts" variant="inverse">
                  <Icon name="plus" size={16} />
                  Create or select
                </ButtonLink>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <AddressMark
                  address={account.address}
                  size={46}
                  className="border-on-deep/20 bg-on-deep/10 text-accent-line"
                />
                <div className="min-w-0">
                  <h2 className="truncate text-2xl font-semibold tracking-[-0.02em]">
                    {account.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-on-deep-muted">
                    Ed25519 key · held in this browser
                  </p>
                </div>
              </div>

              <div className="rounded-[10px] border border-on-deep/15 bg-on-deep/[0.04] p-3">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-on-deep-muted uppercase">
                  Address
                </p>
                <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-on-deep sm:text-xs">
                  {account.address}
                </p>
              </div>

              <div className="rounded-[12px] border border-on-deep/15 bg-on-deep/[0.05] p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-[0.14em] text-on-deep-muted uppercase">
                      Node-reported balance
                    </p>
                    <p
                      data-testid="home-balance-amount"
                      className="balance mt-1 text-4xl font-semibold tracking-[-0.02em] break-all"
                    >
                      {balanceAmount(balance)}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-on-deep-muted">
                      <span data-testid="home-balance-freshness">
                        <Badge tone={presentation.tone} dot>
                          {presentation.label}
                        </Badge>
                      </span>
                      <span>{presentation.detail}</span>
                    </p>
                    <p className="mt-2 text-sm text-on-deep-muted">
                      Last successful refresh:{' '}
                      {balance.fetchedAt === null ? (
                        'Never'
                      ) : (
                        <time
                          data-testid="home-balance-refreshed-time"
                          dateTime={balance.fetchedAt}
                        >
                          {refreshTime(balance.fetchedAt)}
                        </time>
                      )}
                    </p>
                  </div>
                </div>

                {balance.pending.length === 0 ? null : (
                  <div className="mt-4 rounded-[10px] border border-warning/35 bg-warning-soft/95 p-3 text-warning">
                    <p className="text-sm font-semibold">Pending payments</p>
                    <p className="mt-1 text-sm leading-relaxed">
                      This balance may not include these payments until the node
                      confirms them. An unknown outcome is not a debit or a
                      confirmed payment.
                    </p>
                    <ul className="mt-2 grid gap-1.5 text-sm">
                      {balance.pending.map((pending) => (
                        <li
                          key={pending.activityId}
                          className="flex flex-wrap items-baseline gap-x-2"
                        >
                          <span className="font-semibold">
                            {PENDING_LABEL[pending.status]}
                          </span>
                          <span>
                            {formatUnits(pending.amount)} units to{' '}
                            <span className="font-mono">
                              {shortAddress(pending.recipient)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {balance.error === null ? null : (
                  <InlineNotice tone="danger" className="mt-4">
                    {balance.error}
                  </InlineNotice>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      void balance.refresh().then(() => {
                        if (selectedProfile !== null) {
                          void checkConnection(selectedProfile)
                        }
                      })
                    }}
                    disabled={!canRefresh}
                  >
                    <Icon name="refresh" size={15} />
                    {balance.refreshing ? 'Refreshing…' : 'Refresh'}
                  </Button>
                  <ButtonLink href="#/send" variant="inverse">
                    <Icon name="send" size={16} />
                    Send
                  </ButtonLink>
                  <a
                    href="#/receive"
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-on-deep/20 px-4 py-2 text-sm font-semibold text-on-deep transition-colors hover:bg-on-deep/10"
                  >
                    <Icon name="arrow-down-left" size={16} />
                    Receive
                  </a>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
                <Icon name="node" size={17} />
              </span>
              <h2 className="text-lg font-semibold tracking-[-0.01em]">
                Node connection
              </h2>
            </div>
            {selectedProfile === null ? (
              <p className="mt-2 max-w-2xl text-sm text-muted">
                {runtimeConfigLoading
                  ? 'Loading runtime configuration…'
                  : 'No node profile is selected. Add the dedicated node or a custom compatible node in Settings.'}
              </p>
            ) : (
              <>
                <p className="mt-2 max-w-2xl text-sm">
                  <span className="font-medium">{selectedProfile.name}</span>
                  <span className="text-muted">
                    {' '}
                    · {selectedProfile.networkLabel} (user-assigned)
                  </span>
                </p>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
                  Compatibility is checked separately from the browser network
                  hint. The network label is assigned by you, not proven by the
                  node.
                </p>
              </>
            )}
          </div>
          {selectedProfile === null ? null : (
            <Badge tone={CONNECTION_TONE[nodeConnection]} dot>
              {CONNECTION_LABEL[nodeConnection]}
            </Badge>
          )}
        </div>

        {nodeError === null ? null : (
          <InlineNotice tone="danger" className="mt-3">
            {nodeError}
          </InlineNotice>
        )}

        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <ButtonLink href="#/settings" size="sm" variant="secondary">
            <Icon name="settings" size={15} />
            Node settings
          </ButtonLink>
          {selectedProfile === null ? (
            <ButtonLink href="#/settings" size="sm" variant="primary">
              <Icon name="plus" size={15} />
              Add a node profile
            </ButtonLink>
          ) : null}
        </div>
      </Card>

      {showBackupReminder ? (
        <InlineNotice tone="warning">
          <p className="font-medium">
            Backup reminder: this vault has not been saved since it last
            changed.
          </p>
          <p className="mt-1 text-sm leading-relaxed">
            The encrypted backup requires both the file and its password. There
            is no separate recovery key.
          </p>
          <div className="mt-3">
            <ButtonLink href="#/settings" size="sm" variant="secondary">
              <Icon name="download" size={15} />
              Back up now
            </ButtonLink>
          </div>
        </InlineNotice>
      ) : null}

      <div className="rounded-[14px] border border-line/90 bg-surface shadow-panel">
        <button
          type="button"
          onClick={() => setTechnicalOpen((open) => !open)}
          aria-expanded={technicalOpen}
          aria-controls={technicalId}
          className="flex min-h-11 w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          <span className="flex items-center gap-2">
            <Icon name="settings" size={16} className="text-muted" />
            Technical details
          </span>
          <Icon
            name="chevron-right"
            size={16}
            className={`text-muted transition-transform motion-reduce:transition-none ${
              technicalOpen ? 'rotate-90' : ''
            }`}
          />
        </button>
        <div
          id={technicalId}
          hidden={!technicalOpen}
          className="grid gap-5 border-t border-line p-5 text-sm"
        >
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Node URL</dt>
              <dd className="mt-0.5 font-mono text-xs break-all">
                {selectedProfile?.baseUrl ?? 'No node profile selected'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Tip hash</dt>
              <dd className="mt-0.5 font-mono text-xs break-all">
                {nodeInfo?.tip_hash ?? 'Not loaded'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Tip height</dt>
              <dd className="mt-0.5 font-medium tabular">{tipHeight}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Peers</dt>
              <dd className="mt-0.5 font-medium tabular">{peers}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Network label</dt>
              <dd className="mt-0.5 font-medium">
                {selectedProfile === null
                  ? 'No node profile selected'
                  : `${selectedProfile.networkLabel} (user-assigned)`}
              </dd>
            </div>
          </dl>

          <div className="border-t border-line pt-4">
            <h3 className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">
              Vault
            </h3>
            <div className="mt-3">
              <VaultSummary label={vaultLabel} accounts={accounts.length} />
            </div>
          </div>

          {reconciliationError === null ? null : (
            <InlineNotice tone="danger">
              <p>{reconciliationError}</p>
              <div className="mt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void retryReconciliation()
                  }}
                >
                  <Icon name="refresh" size={15} />
                  Retry reconciliation
                </Button>
              </div>
            </InlineNotice>
          )}

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                void checkConnection()
              }}
              disabled={
                !online ||
                selectedProfile === null ||
                nodeConnection === 'checking'
              }
            >
              <Icon name="refresh" size={15} />
              {nodeConnection === 'checking'
                ? 'Checking…'
                : 'Check connection'}
            </Button>
            <ButtonLink href="#/settings" size="sm" variant="ghost">
              Node settings
            </ButtonLink>
          </div>
          <p className="text-sm leading-relaxed text-muted">
            Connection checks are read-only. Signing always happens in this
            browser. A successful check does not prove chain identity or honest
            balances.
          </p>
        </div>
      </div>

      {!online ? (
        <InlineNotice tone="warning">
          The browser reports no network connection. Cached public data may still
          be visible, but node refresh and payment preparation are disabled until
          it reports a connection. This is a browser hint, not proof that the
          node is unreachable.
        </InlineNotice>
      ) : null}
    </div>
  )
}
