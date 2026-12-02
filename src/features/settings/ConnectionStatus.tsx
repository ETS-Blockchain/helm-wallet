import { Badge, Button, InlineNotice } from '../../app/ui'
import type { NodeConnectionState } from './connection'
import type { NodeInfo } from '../../lib/helm/schemas'
import type { NodeProfile } from '../../lib/helm/types'
import { isInsecureNodeUrl } from './urlValidation'

const STATE_TONE: Record<
  NodeConnectionState,
  'neutral' | 'success' | 'warning' | 'danger'
> = {
  idle: 'neutral',
  checking: 'neutral',
  ready: 'success',
  unreachable: 'danger',
  incompatible: 'warning',
}

const STATE_LABEL: Record<NodeConnectionState, string> = {
  idle: 'Not checked',
  checking: 'Checking…',
  ready: 'Ready',
  unreachable: 'Unreachable',
  incompatible: 'Incompatible',
}

export interface ConnectionStatusProps {
  profile: NodeProfile | null
  state: NodeConnectionState
  info: NodeInfo | null
  error: string | null
  online: boolean
  onCheck: () => void
}

export function ConnectionStatus({
  profile,
  state,
  info,
  error,
  online,
  onCheck,
}: ConnectionStatusProps) {
  if (profile === null) {
    return (
      <InlineNotice tone="info">
        Select a node profile to check a connection.
      </InlineNotice>
    )
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
        <span className="break-all font-mono text-xs text-muted">
          {profile.baseUrl}
        </span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={onCheck}
          disabled={!online || state === 'checking'}
        >
          {state === 'checking' ? 'Checking…' : 'Check connection'}
        </Button>
      </div>

      {!online ? (
        <InlineNotice tone="warning">
          This browser is offline. Connection checks are disabled.
        </InlineNotice>
      ) : null}

      {isInsecureNodeUrl(profile.baseUrl) ? (
        <InlineNotice tone="warning">
          This profile uses unencrypted HTTP. Use HTTPS for any node that is not
          on this machine.
        </InlineNotice>
      ) : null}

      {error === null ? null : (
        <InlineNotice tone={state === 'ready' ? 'info' : 'danger'}>
          {error}
        </InlineNotice>
      )}

      {info === null ? null : (
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
          <dt className="text-muted">Tip height</dt>
          <dd className="font-medium tabular">{info.tip_height.toString()}</dd>
          <dt className="text-muted">Available supply</dt>
          <dd className="font-medium tabular">
            {info.available_supply.toString()}
          </dd>
          <dt className="text-muted">Peers</dt>
          <dd className="font-medium tabular">{info.peers.length}</dd>
          <dt className="text-muted">Node public key</dt>
          <dd className="break-all font-mono text-xs">{info.public_key}</dd>
          <dt className="text-muted">Tip hash</dt>
          <dd className="break-all font-mono text-xs">{info.tip_hash}</dd>
        </dl>
      )}

      <p className="text-xs text-muted">
        A successful check proves the node answered with a compatible
        <code className="mx-1 rounded bg-surface-muted px-1">/info</code>
        response. It does not prove synchronization, chain identity, or honest
        balances.
      </p>
    </div>
  )
}
