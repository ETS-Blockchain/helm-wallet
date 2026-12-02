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
  | 'unreachable'
  | 'incompatible'

export interface NodeConnectionResult {
  state: Exclude<NodeConnectionState, 'idle' | 'checking'>
  info: NodeInfo | null
  error: string | null
}

type InfoClient = Pick<HelmClient, 'getInfo'>

/**
 * Requests `/info` only through the supplied same-origin client. Any HTTP
 * response establishes reachability; strict decoding establishes compatibility.
 */
export async function checkNodeConnection(
  client: InfoClient,
  options: { signal?: AbortSignal } = {},
): Promise<NodeConnectionResult> {
  try {
    const info = await client.getInfo(
      options.signal === undefined ? {} : { signal: options.signal },
    )
    return { state: 'ready', info, error: null }
  } catch (error) {
    const unreachable =
      isHelmTransportError(error) || isHelmAbortError(error)
    return {
      state: unreachable ? 'unreachable' : 'incompatible',
      info: null,
      error: unreachable
        ? 'The Helm node could not be reached.'
        : 'The Helm node response is incompatible or returned an error.',
    }
  }
}
