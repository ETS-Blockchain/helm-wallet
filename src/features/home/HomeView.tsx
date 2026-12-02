import { useApp } from '../../app/appContext'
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

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <h2 className="text-lg font-semibold">Vault</h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <dt className="text-muted">State</dt>
          <dd className="font-medium">
            {vaultStatus?.exists === true
              ? vaultStatus.locked
                ? 'Locked'
                : 'Unlocked'
              : 'Not created'}
          </dd>
          <dt className="text-muted">Accounts</dt>
          <dd className="font-medium tabular">{accounts.length}</dd>
        </dl>
        <p className="mt-4 text-sm text-muted">
          Private keys are generated and encrypted in this browser. The node
          never receives them.
        </p>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Selected account</h2>
        {selectedAccount === null ? (
          <p className="mt-3 text-sm text-muted">
            No account is selected yet.
          </p>
        ) : (
          <div className="mt-3 space-y-2 text-sm">
            <p className="font-medium">{selectedAccount.name}</p>
            <p className="break-all font-mono text-xs text-muted">
              {selectedAccount.address}
            </p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink href="#/accounts" size="sm">
            Manage accounts
          </ButtonLink>
          <ButtonLink href="#/receive" size="sm">
            Receive
          </ButtonLink>
        </div>
      </Card>

      <Card className="lg:col-span-2">
        <h2 className="text-lg font-semibold">Node connection</h2>
        <div className="mt-3 text-sm">
          {runtimeConfigLoading && selectedProfile === null ? (
            <p className="text-muted">Loading runtime configuration…</p>
          ) : selectedProfile === null ? (
            <p className="text-muted">
              No node profile is selected. Add the dedicated node or a custom
              compatible node in Settings.
            </p>
          ) : (
            <>
              <dl className="grid gap-2 sm:grid-cols-2">
                <dt className="text-muted">Profile</dt>
                <dd className="font-medium">{selectedProfile.name}</dd>
                <dt className="text-muted">Network label</dt>
                <dd className="font-medium">
                  {selectedProfile.networkLabel} (user-assigned)
                </dd>
                <dt className="text-muted">URL</dt>
                <dd className="break-all font-mono text-xs">
                  {selectedProfile.baseUrl}
                </dd>
                <dt className="text-muted">Connection</dt>
                <dd>
                  <Badge tone={CONNECTION_TONE[nodeConnection]}>
                    {CONNECTION_LABEL[nodeConnection]}
                  </Badge>
                </dd>
                {nodeInfo === null ? null : (
                  <>
                    <dt className="text-muted">Tip height</dt>
                    <dd className="font-medium tabular">
                      {nodeInfo.tip_height.toString()}
                    </dd>
                  </>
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
        <div className="mt-4 flex flex-wrap gap-2">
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
            {nodeConnection === 'checking' ? 'Checking…' : 'Check connection'}
          </Button>
          <ButtonLink href="#/settings" size="sm">
            Node settings
          </ButtonLink>
          <ButtonLink href="#/send" size="sm" variant="primary">
            Prepare a payment
          </ButtonLink>
        </div>
      </Card>

      {!online ? (
        <InlineNotice tone="warning" className="lg:col-span-2">
          This browser is offline. Cached public data may still be visible, but
          node refresh and payment preparation are disabled until the connection
          returns.
        </InlineNotice>
      ) : null}
    </div>
  )
}
