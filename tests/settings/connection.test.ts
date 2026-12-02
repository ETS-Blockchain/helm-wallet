import { describe, expect, it, vi } from 'vitest'

import {
  HelmAbortError,
  HelmIncompatibleResponseError,
  HelmTransportError,
} from '../../src/lib/helm/errors'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import { checkNodeConnection } from '../../src/features/settings/connection'

const INFO: NodeInfo = {
  tip_hash: 'aa'.repeat(32),
  tip_height: 42n,
  available_supply: 1_000n,
  public_key: 'bb'.repeat(32),
  peers: ['peer-a'],
  cummulative_difficulty: 'cc'.repeat(32),
}

describe('node connection classification', () => {
  it('reports ready with decoded info', async () => {
    const client = { getInfo: vi.fn(async () => INFO) }
    await expect(checkNodeConnection(client)).resolves.toEqual({
      state: 'ready',
      info: INFO,
      error: null,
    })
  })

  it('reports unreachable for transport and abort failures', async () => {
    const transport = {
      getInfo: vi.fn(async () => {
        throw new HelmTransportError('offline')
      }),
    }
    await expect(checkNodeConnection(transport)).resolves.toMatchObject({
      state: 'unreachable',
      info: null,
    })

    const abort = {
      getInfo: vi.fn(async () => {
        throw new HelmAbortError('cancelled')
      }),
    }
    await expect(checkNodeConnection(abort)).resolves.toMatchObject({
      state: 'unreachable',
    })
  })

  it('reports incompatible for malformed or failed responses', async () => {
    const client = {
      getInfo: vi.fn(async () => {
        throw new HelmIncompatibleResponseError('bad fields')
      }),
    }
    const result = await checkNodeConnection(client)
    expect(result.state).toBe('incompatible')
    expect(result.info).toBeNull()
    expect(result.error).toMatch(/incompatible/i)
  })

  it('passes an abort signal through to the client', async () => {
    const controller = new AbortController()
    const getInfo = vi.fn(async () => INFO)
    await checkNodeConnection({ getInfo }, { signal: controller.signal })
    expect(getInfo).toHaveBeenCalledWith({ signal: controller.signal })
  })
})
