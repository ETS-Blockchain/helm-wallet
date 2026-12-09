import { describe, expect, it, vi } from 'vitest'

import {
  HelmAbortError,
  HelmHttpError,
  HelmIncompatibleResponseError,
  HelmTransportError,
} from '../../src/lib/helm/errors'
import type { NodeInfo } from '../../src/lib/helm/schemas'
import type { HealthStatus } from '../../src/lib/helm/types'
import { checkNodeConnection } from '../../src/features/settings/connection'

const INFO: NodeInfo = {
  tip_hash: 'aa'.repeat(32),
  tip_height: 42n,
  available_supply: 1_000n,
  public_key: 'bb'.repeat(32),
  peers: ['peer-a'],
  cummulative_difficulty: 'cc'.repeat(32),
}

const HEALTH: HealthStatus = {
  status: 'ok',
  syncing: false,
  needs_reindex: false,
  tip_height: 42,
  tip_hash: 'aa'.repeat(32),
}

function client(
  health: () => Promise<HealthStatus>,
  info: () => Promise<NodeInfo> = async () => INFO,
) {
  return { getHealth: vi.fn(health), getInfo: vi.fn(info) }
}

describe('node connection classification', () => {
  it('reports ready with health and decoded info', async () => {
    await expect(checkNodeConnection(client(async () => HEALTH))).resolves.toEqual({
      state: 'ready',
      health: HEALTH,
      info: INFO,
      syncing: false,
      error: null,
    })
  })

  it('reports syncing without blocking reads', async () => {
    const result = await checkNodeConnection(
      client(async () => ({ ...HEALTH, syncing: true })),
    )
    expect(result).toMatchObject({ state: 'ready', syncing: true })
  })

  it('reports quarantine as a distinct state', async () => {
    const quarantined: HealthStatus = {
      ...HEALTH,
      status: 'reindex_required',
      needs_reindex: true,
    }
    await expect(
      checkNodeConnection(client(async () => quarantined)),
    ).resolves.toMatchObject({
      state: 'quarantined',
      health: quarantined,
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
        health: null,
        info: null,
      })
    }
  })

  it('treats a missing /health on an old node as incompatible', async () => {
    const result = await checkNodeConnection({
      getHealth: vi.fn(async () => {
        throw new HelmHttpError(404, 'not found')
      }),
      getInfo: vi.fn(async () => INFO),
    })

    expect(result).toMatchObject({
      state: 'incompatible',
      health: null,
      info: null,
    })
  })

  it('reports incompatible for malformed or failed health responses', async () => {
    const result = await checkNodeConnection(
      client(async () => {
        throw new HelmIncompatibleResponseError('bad fields')
      }),
    )
    expect(result.state).toBe('incompatible')
    expect(result.health).toBeNull()
    expect(result.error).toMatch(/incompatible/i)
  })

  it('keeps a ready node when only info fails', async () => {
    const result = await checkNodeConnection(
      client(
        async () => HEALTH,
        async () => {
          throw new HelmTransportError('info down')
        },
      ),
    )

    expect(result).toMatchObject({
      state: 'ready',
      info: null,
      error: 'Node details are unavailable.',
    })
  })

  it('passes an abort signal through to health and info', async () => {
    const controller = new AbortController()
    const fake = client(async () => HEALTH)
    await checkNodeConnection(fake, { signal: controller.signal })
    expect(fake.getHealth).toHaveBeenCalledWith({ signal: controller.signal })
    expect(fake.getInfo).toHaveBeenCalledWith({ signal: controller.signal })
  })
})
