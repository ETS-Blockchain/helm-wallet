import { useApp } from '../../app/appContext'
import { AddressMark } from '../../app/AddressMark'
import { Icon } from '../../app/icons'
import type { IconName } from '../../app/icons'
import { Badge, Button, ButtonLink, Card, InlineNotice } from '../../app/ui'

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

function Stat({
  icon,
  label,
  value,
  hint,
}: {
  icon: IconName
  label: string
  value: string
  hint: string
}) {
  return (
    <div className="rounded-[12px] border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
          {label}
        </span>
        <Icon name={icon} size={15} className="text-muted" />
      </div>
      <p className="balance mt-2 text-2xl font-semibold break-all">{value}</p>
      <p className="mt-0.5 text-xs text-muted">{hint}</p>
    </div>
  )
}

export function HomeView() {
  const {
    vaultStatus,
    selectedAccount,
    runtimeConfigLoading,
    online,
    accounts,
    selectedProfile,
    nodeConnection,
    nodeInfo,
    nodeError,
    checkConnection,
  } = useApp()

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
  const supply =
    nodeInfo === null ? 'Not loaded' : nodeInfo.available_supply.toString()
  const account = selectedAccount

  return (
    <div className="grid gap-5 2xl:gap-6">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] 2xl:gap-6">
        <section className="plate-in relative overflow-hidden rounded-[16px] border border-panel-deep/50 bg-panel-deep p-5 text-on-deep shadow-lift sm:p-6 lg:p-7">
          <div
            aria-hidden="true"
            className="plate-lines pointer-events-none absolute inset-0"
          />
          <div className="relative flex h-full flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-on-deep-muted uppercase">
                Selected account
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-on-deep/15 px-2.5 py-1 text-[11px] font-medium text-on-deep-muted">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-accent-line"
                />
                {account === null ? 'None selected' : 'Active'}
              </span>
            </div>

            {account === null ? (
              <>
                <h2 className="mt-5 text-2xl font-semibold tracking-[-0.02em]">
                  No account selected
                </h2>
                <p className="mt-2 max-w-md text-sm text-on-deep-muted">
                  Create an independent key or select an existing account to
                  send and receive Helm units.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <ButtonLink href="#/accounts" variant="inverse">
                    <Icon name="plus" size={16} />
                    Create or select
                  </ButtonLink>
                </div>
              </>
            ) : (
              <>
                <div className="mt-5 flex items-center gap-3">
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

                <div className="mt-5 rounded-[10px] border border-on-deep/15 bg-on-deep/[0.04] p-3">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-on-deep-muted uppercase">
                    Address
                  </p>
                  <p className="mt-1 font-mono text-[11px] leading-relaxed break-all text-on-deep sm:text-xs">
                    {account.address}
                  </p>
                </div>

                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  <ButtonLink href="#/send" variant="inverse">
                    <Icon name="send" size={16} />
                    New payment
                  </ButtonLink>
                  <a
                    href="#/receive"
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-on-deep/20 px-4 py-2 text-sm font-semibold text-on-deep transition-colors hover:bg-on-deep/10"
                  >
                    <Icon name="arrow-down-left" size={16} />
                    Show address
                  </a>
                </div>
              </>
            )}
          </div>
        </section>

        <Card className="flex flex-col" padding="lg">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
              <Icon name="shield" size={17} />
            </span>
            <h2 className="text-base font-semibold">Vault status</h2>
          </div>

          <dl className="mt-4 grid text-sm">
            <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
              <dt className="text-muted">State</dt>
              <dd className="font-medium">{vaultLabel}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
              <dt className="text-muted">Accounts</dt>
              <dd className="font-medium tabular">{accounts.length}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
              <dt className="text-muted">Encryption</dt>
              <dd className="font-medium">AES-256-GCM</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="text-muted">Auto-lock</dt>
              <dd className="font-medium">15 minutes</dd>
            </div>
          </dl>

          <div className="mt-auto pt-4">
            <ButtonLink
              href="#/settings"
              size="sm"
              variant="secondary"
              className="w-full"
            >
              <Icon name="download" size={15} />
              Backup &amp; security
            </ButtonLink>
          </div>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          icon="layers"
          label="Accounts"
          value={accounts.length.toString()}
          hint="independent keys in the vault"
        />
        <Stat
          icon="node"
          label="Peers"
          value={peers}
          hint="reported by the node"
        />
        <Stat
          icon="activity"
          label="Tip height"
          value={tipHeight}
          hint="latest block reported"
        />
        <Stat
          icon="wallet"
          label="Available supply"
          value={supply}
          hint="current UTXO set"
        />
      </div>

      <Card padding="lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.01em]">
              Node connection
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              A check proves the node answered with a compatible{' '}
              <code className="rounded bg-surface-muted px-1 font-mono text-xs">
                /info
              </code>{' '}
              response. It does not prove chain identity or honest balances.
            </p>
          </div>
          {selectedProfile === null ? null : (
            <Badge tone={CONNECTION_TONE[nodeConnection]} dot>
              {CONNECTION_LABEL[nodeConnection]}
            </Badge>
          )}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 text-sm">
            {runtimeConfigLoading && selectedProfile === null ? (
              <p className="text-muted">Loading runtime configuration…</p>
            ) : selectedProfile === null ? (
              <div className="rounded-[10px] border border-dashed border-line bg-surface-muted/50 p-4">
                <p className="text-muted">
                  No node profile is selected. Add the dedicated node or a
                  custom compatible node in Settings.
                </p>
              </div>
            ) : (
              <>
                <dl className="grid gap-x-8 gap-y-4 rounded-[12px] border border-line bg-surface-muted/40 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">Profile</dt>
                    <dd className="mt-0.5 font-medium">
                      {selectedProfile.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Network label</dt>
                    <dd className="mt-0.5 font-medium">
                      {selectedProfile.networkLabel} (user-assigned)
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted">URL</dt>
                    <dd className="mt-0.5 font-mono text-xs break-all">
                      {selectedProfile.baseUrl}
                    </dd>
                  </div>
                  {nodeInfo === null ? null : (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-muted">Tip hash</dt>
                      <dd className="mt-0.5 font-mono text-xs break-all">
                        {nodeInfo.tip_hash}
                      </dd>
                    </div>
                  )}
                </dl>
                {nodeError === null ? null : (
                  <InlineNotice tone="danger" className="mt-3">
                    {nodeError}
                  </InlineNotice>
                )}
              </>
            )}
          </div>

          <div className="rounded-[12px] border border-line bg-surface-muted/50 p-4">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              Node actions
            </p>
            <div className="mt-3 grid gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="w-full"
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
              <ButtonLink
                href="#/settings"
                size="sm"
                variant="secondary"
                className="w-full"
              >
                Node settings
              </ButtonLink>
              {selectedProfile === null ? (
                <ButtonLink href="#/settings" size="sm" variant="primary">
                  <Icon name="plus" size={15} />
                  Add a node profile
                </ButtonLink>
              ) : (
                <ButtonLink href="#/send" size="sm" variant="primary">
                  <Icon name="send" size={15} />
                  Prepare a payment
                </ButtonLink>
              )}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Connection checks are read-only. Signing always happens in this
              browser.
            </p>
          </div>
        </div>
      </Card>

      {!online ? (
        <InlineNotice tone="warning">
          This browser is offline. Cached public data may still be visible, but
          node refresh and payment preparation are disabled until the connection
          returns.
        </InlineNotice>
      ) : null}
    </div>
  )
}
