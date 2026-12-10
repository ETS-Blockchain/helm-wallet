import type { HelmClient } from '../../lib/helm/client'
import {
  isHelmAbortError,
  isHelmTransportError,
} from '../../lib/helm/errors'
import type { NodeInfo } from '../../lib/helm/schemas'

export type NodeConnectionState =
  | 'idle'
  | 'checking'
  | 'ready'
  | 'quarantined'
  | 'unreachable'
  | 'incompatible'

export interface NodeConnectionResult {
  state: Exclude<NodeConnectionState, 'idle' | 'checking'>
  info: NodeInfo | null
  syncing: boolean
  error: string | null
}

type InfoClient = Pick<HelmClient, 'getInfo'>

function failureState(error: unknown): 'unreachable' | 'incompatible' {
  return isHelmTransportError(error) || isHelmAbortError(error)
    ? 'unreachable'
    : 'incompatible'
}

/**
 * `/info` is the single authority for reachability, sync, quarantine, and tip
 * detail. A quarantined node answers `503` with a structured body that the
 * client resolves, so failure here means the node is unreachable or not
 * speaking the pinned API.
 */
export async function checkNodeConnection(
  client: InfoClient,
  options: { signal?: AbortSignal } = {},
): Promise<NodeConnectionResult> {
  const requestOptions =
    options.signal === undefined ? {} : { signal: options.signal }

  try {
    const info = await client.getInfo(requestOptions)
    return {
      state: info.status === 'quarantined' ? 'quarantined' : 'ready',
      info,
      syncing: info.syncing,
      error: null,
    }
  } catch (error) {
    const state = failureState(error)
    return {
      state,
      info: null,
      syncing: false,
      error:
        state === 'unreachable'
          ? 'The Helm node could not be reached.'
          : 'The Helm node response is incompatible or returned an error.',
    }
  }
}
