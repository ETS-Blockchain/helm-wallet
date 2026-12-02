import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  RuntimeConfigError,
  loadRuntimeConfig,
  parseRuntimeConfig,
  runtimeConfigErrorMessage,
} from '../../src/app/runtimeConfig'

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('runtime configuration', () => {
  it('parses a dedicated node profile and trims a trailing slash', () => {
    expect(
      parseRuntimeConfig({
        dedicatedNode: {
          name: 'Dedicated Node',
          baseUrl: 'http://helm-node:3333/',
          networkLabel: 'helm-testnet',
        },
      }),
    ).toEqual({
      dedicatedNode: {
        name: 'Dedicated Node',
        baseUrl: 'http://helm-node:3333',
        networkLabel: 'helm-testnet',
      },
    })
  })

  it('parses standalone configuration', () => {
    expect(parseRuntimeConfig({ dedicatedNode: null })).toEqual({
      dedicatedNode: null,
    })
  })

  it('rejects malformed configuration', () => {
    expect(() => parseRuntimeConfig(null)).toThrow(RuntimeConfigError)
    expect(() => parseRuntimeConfig({ dedicatedNode: 'node' })).toThrow(
      RuntimeConfigError,
    )
    expect(() =>
      parseRuntimeConfig({
        dedicatedNode: { name: '', baseUrl: 'http://node', networkLabel: 'x' },
      }),
    ).toThrow(RuntimeConfigError)
    expect(() =>
      parseRuntimeConfig({
        dedicatedNode: { name: 'n', baseUrl: '   ', networkLabel: 'x' },
      }),
    ).toThrow(RuntimeConfigError)
    expect(() =>
      parseRuntimeConfig({
        dedicatedNode: {
          name: 'n',
          baseUrl: `http://${'a'.repeat(2_100)}`,
          networkLabel: 'x',
        },
      }),
    ).toThrow(RuntimeConfigError)
  })

  it('loads only the same-origin config route with safe request options', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        dedicatedNode: {
          name: 'Dedicated Node',
          baseUrl: 'http://helm-node:3333',
          networkLabel: 'helm-testnet',
        },
      }),
    )
    const config = await loadRuntimeConfig({ fetch: fetchMock as typeof fetch })

    expect(config.dedicatedNode?.baseUrl).toBe('http://helm-node:3333')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/config',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      }),
    )
  })

  it('maps request failures, non-OK responses, and invalid JSON to typed errors', async () => {
    await expect(
      loadRuntimeConfig({
        fetch: vi.fn(async () => {
          throw new TypeError('offline')
        }) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUEST_FAILED' })

    await expect(
      loadRuntimeConfig({
        fetch: vi.fn(async () => jsonResponse({}, 503)) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUEST_FAILED' })

    await expect(
      loadRuntimeConfig({
        fetch: vi.fn(
          async () =>
            new Response('not json', {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        ) as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_INVALID' })
  })

  it('returns a safe message for unknown failures', () => {
    expect(runtimeConfigErrorMessage(new Error('boom'))).toBe(
      'The runtime configuration could not be loaded.',
    )
    expect(
      runtimeConfigErrorMessage(
        new RuntimeConfigError('specific', 'CONFIG_INVALID'),
      ),
    ).toBe('specific')
  })
})
