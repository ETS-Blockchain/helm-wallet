import { describe, expect, it, vi } from 'vitest'

import {
  HelmAbortError,
  HelmHttpError,
  HelmIncompatibleResponseError,
  HelmTransportError,
} from '../../src/lib/helm/errors'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import { checkNodeConnection } from '../../src/features/settings/connection'

const INFO: NodeInfo = {
  status: 'ok',
  syncing: false,
  tip_hash: 'aa'.repeat(32),
  tip_height: 42n,
  available_supply: 1_000n,
  public_key: 'bb'.repeat(32),
  peers: ['peer-a'],
  cummulative_difficulty: 'cc'.repeat(32),
}

function client(info: () => Promise<NodeInfo> = async () => INFO) {
  return { getInfo: vi.fn(info) }
}

describe('node connection classification', () => {
  it('reports ready with decoded info', async () => {
    await expect(checkNodeConnection(client())).resolves.toEqual({
      state: 'ready',
      info: INFO,
      syncing: false,
      error: null,
    })
  })

  it('reports syncing without blocking reads', async () => {
    const result = await checkNodeConnection(
      client(async () => ({ ...INFO, syncing: true })),
    )
    expect(result).toMatchObject({ state: 'ready', syncing: true })
  })

  it('reports quarantine as a distinct state', async () => {
    const quarantined: NodeInfo = {
      ...INFO,
      status: 'quarantined',
    }
    await expect(
      checkNodeConnection(client(async () => quarantined)),
    ).resolves.toMatchObject({
      state: 'quarantined',
      info: quarantined,
      syncing: false,
    })
  })

  it('reports unreachable for transport and abort failures', async () => {
    for (const error of [
      new HelmTransportError('offline'),
      new HelmAbortError('cancelled'),
    ]) {
      await expect(
        checkNodeConnection(
          client(async () => {
            throw error
          }),
        ),
      ).resolves.toMatchObject({
        state: 'unreachable',
        info: null,
      })
    }
  })

  it('treats a missing /info on an old node as incompatible', async () => {
    const result = await checkNodeConnection(
      client(async () => {
        throw new HelmHttpError(404, 'not found')
      }),
    )

    expect(result).toMatchObject({
      state: 'incompatible',
      info: null,
    })
  })

  it('reports incompatible for malformed or failed info responses', async () => {
    const result = await checkNodeConnection(
      client(async () => {
        throw new HelmIncompatibleResponseError('bad fields')
      }),
    )
    expect(result.state).toBe('incompatible')
    expect(result.info).toBeNull()
    expect(result.error).toMatch(/incompatible/i)
  })

  it('passes an abort signal through to info', async () => {
    const controller = new AbortController()
    const fake = client()
    await checkNodeConnection(fake, { signal: controller.signal })
    expect(fake.getInfo).toHaveBeenCalledWith({ signal: controller.signal })
  })
})
