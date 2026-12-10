import type { HelmClient } from '../../lib/helm/client'
import {
  isHelmAbortError,
  isHelmTransportError,
} from '../../lib/helm/errors'
import type { NodeInfo } from '../../lib/helm/schemas'
import type { HealthStatus } from '../../lib/helm/types'

export type NodeConnectionState =
  | 'idle'
  | 'checking'
  | 'ready'
  | 'quarantined'
  | 'unreachable'
  | 'incompatible'

export interface NodeConnectionResult {
  state: Exclude<NodeConnectionState, 'idle' | 'checking'>
  health: HealthStatus | null
  info: NodeInfo | null
  syncing: boolean
  error: string | null
}

type HealthClient = Pick<HelmClient, 'getHealth' | 'getInfo'>

function failureState(error: unknown): 'unreachable' | 'incompatible' {
  return isHelmTransportError(error) || isHelmAbortError(error)
    ? 'unreachable'
    : 'incompatible'
}

/**
 * `/health` is the authority for reachability, sync, and quarantine. `/info`
 * runs alongside for panel detail: its failure never blocks a ready node.
 */
export async function checkNodeConnection(
  client: HealthClient,
  options: { signal?: AbortSignal } = {},
): Promise<NodeConnectionResult> {
  const requestOptions =
    options.signal === undefined ? {} : { signal: options.signal }

  const [healthOutcome, infoOutcome] = await Promise.allSettled([
    client.getHealth(requestOptions),
    client.getInfo(requestOptions),
  ])

  if (healthOutcome.status === 'rejected') {
    const state = failureState(healthOutcome.reason)
    return {
      state,
      health: null,
      info: null,
      syncing: false,
      error:
        state === 'unreachable'
          ? 'The Helm node could not be reached.'
          : 'The Helm node response is incompatible or returned an error.',
    }
  }

  const health = healthOutcome.value
  const info = infoOutcome.status === 'fulfilled' ? infoOutcome.value : null
  return {
    state: health.needs_reindex ? 'quarantined' : 'ready',
    health,
    info,
    syncing: health.syncing,
    error: info === null ? 'Node details are unavailable.' : null,
  }
}
