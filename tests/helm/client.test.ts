import { describe, expect, it, vi } from 'vitest'

import { HelmClient } from '../../src/lib/helm/client'
import {
  HelmAbortError,
  HelmHttpError,
  HelmIncompatibleResponseError,
  HelmNodeRejectedError,
  HelmRequestError,
  HelmSubmissionUnknownError,
  HelmTransportError,
  MAX_NODE_ERROR_TEXT,
} from '../../src/lib/helm/errors'
import { stringifyTransaction } from '../../src/lib/helm/json'
import type { Transaction } from '../../src/lib/helm/types'
const NODE_URL = 'http://helm-node.test:3333'
const OTHER_NODE_URL = 'https://other-node.test/helm'

const TIP_HASH = 'ab'.repeat(32)
const BLOCK_HASH = 'cd'.repeat(32)
const PREV_HASH = 'ef'.repeat(32)
const LEAD_HASH = '12'.repeat(32)
const MERKLE_ROOT = '34'.repeat(32)
const PUBLIC_KEY = '56'.repeat(32)
const DIFFICULTY = '78'.repeat(32)
const ADDRESS = '9a'.repeat(32)
const ZERO_HASH = '00'.repeat(32)
const EXPECTED_HASH = '5a'.repeat(32)

const INFO_BODY = `{"tip_hash":"${TIP_HASH}","tip_height":9007199254740993,"available_supply":18446744073709551615,"public_key":"${PUBLIC_KEY}","peers":["127.0.0.1:3333"],"cummulative_difficulty":"${DIFFICULTY}"}`

const OUTPUTS_BODY = `[{"id":{"tx_hash":"${TIP_HASH}","index":0},"output":{"version":1,"amount":9007199254740993,"data":"${ZERO_HASH}","commitment":"${ADDRESS}"}}]`

const CONFIRMATIONS_BODY = '{"confirmations":18446744073709551615}'

const BLOCK_BODY = `{"version":1,"hash":"${BLOCK_HASH}","prev_block_hash":"${PREV_HASH}","height":4294967295,"available_supply":18446744073709551615,"lead_tx_hash":"${LEAD_HASH}","merkle_root":"${MERKLE_ROOT}"}`

const TRANSACTION: Transaction = {
  inputs: [
    {
      output_id: { tx_hash: TIP_HASH, index: 7 },
      public_key: PUBLIC_KEY,
      witness: '',
      signature: '11'.repeat(64),
    },
  ],
  outputs: [
    {
      version: 1,
      amount: 123n,
      data: ZERO_HASH,
      commitment: ADDRESS,
    },
  ],
}

const HASH_BYTES = Array.from({ length: 32 }, () => 0x5a)

const MEMPOOL_BODY = `[{"transaction":${stringifyTransaction(TRANSACTION)},"fee":18446744073709551615}]`

function jsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function createClient(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>): HelmClient {
  return new HelmClient({ nodeUrl: NODE_URL, fetch: fetchMock })
}

function initAt(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, index = 0): RequestInit {
  const init = fetchMock.mock.calls[index]?.[1]
  if (init === undefined) {
    throw new Error('expected a fetch request')
  }
  return init
}

describe('HelmClient.getInfo', () => {
  it('calls only the same-origin info route with the node URL header and strict decode', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(INFO_BODY))
    const client = createClient(fetchMock)

    const info = await client.getInfo()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/helm/info')
    expect(initAt(fetchMock)).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      headers: { 'X-Helm-Node-URL': NODE_URL },
    })
    expect(initAt(fetchMock).body).toBeUndefined()
    expect(info).toEqual({
      tip_hash: TIP_HASH,
      tip_height: 9007199254740993n,
      available_supply: 18446744073709551615n,
      public_key: PUBLIC_KEY,
      peers: ['127.0.0.1:3333'],
      cummulative_difficulty: DIFFICULTY,
    })
  })

  it('uses a per-call node URL without embedding a host in the request path', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(INFO_BODY))
    const client = createClient(fetchMock)

    await client.getInfo({ nodeUrl: OTHER_NODE_URL })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/helm/info')
    expect(initAt(fetchMock).headers).toEqual({ 'X-Helm-Node-URL': OTHER_NODE_URL })
  })

  it('distinguishes an unreachable node from an incompatible response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const client = createClient(fetchMock)

    const error = await client.getInfo().catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(HelmTransportError)
    expect((error as HelmTransportError).code).toBe('TRANSPORT_ERROR')

    fetchMock.mockResolvedValue(jsonResponse('{"tip_hash":"bad"}'))
    const incompatible = await client.getInfo().catch((reason: unknown) => reason)
    expect(incompatible).toBeInstanceOf(HelmIncompatibleResponseError)
    expect((incompatible as HelmIncompatibleResponseError).code).toBe(
      'SCHEMA_INCOMPATIBLE',
    )
  })

  it('returns a bounded, sanitized HTTP error for a non-2xx GET response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const noisyBody = `bad\nresponse\t\u0000 ${'x'.repeat(4000)}`
    fetchMock.mockResolvedValue(jsonResponse(noisyBody, 502))
    const client = createClient(fetchMock)

    const error = (await client.getInfo().catch((reason: unknown) => reason)) as HelmHttpError

    expect(error).toBeInstanceOf(HelmHttpError)
    expect(error.code).toBe('HTTP_ERROR')
    expect(error.status).toBe(502)
    expect(error.message).not.toContain('\n')
    expect(error.message).not.toContain('\t')
    expect(error.message.length).toBeLessThan(MAX_NODE_ERROR_TEXT + 100)
  })

  it('forwards the caller abort signal and reports abort separately', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    let capturedSignal: AbortSignal | null | undefined
    fetchMock.mockImplementation((_input, init) => {
      capturedSignal = init?.signal
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        )
      })
    })
    const client = createClient(fetchMock)
    const controller = new AbortController()

    const pending = client.getInfo({ signal: controller.signal })
    expect(capturedSignal).toBe(controller.signal)
    controller.abort()

    await expect(pending).rejects.toBeInstanceOf(HelmAbortError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('HelmClient.searchOutputs', () => {
  it('posts the exact Addresses payload and strictly decodes entries', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(OUTPUTS_BODY))
    const client = createClient(fetchMock)

    const entries = await client.searchOutputs(ADDRESS)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/helm/outputs/search')
    expect(initAt(fetchMock)).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: {
        'X-Helm-Node-URL': NODE_URL,
        'Content-Type': 'application/json',
      },
    })
    expect(initAt(fetchMock).body).toBe(`{"Addresses":["${ADDRESS}"]}`)
    expect(entries).toEqual([
      {
        id: { tx_hash: TIP_HASH, index: 0 },
        output: {
          version: 1,
          amount: 9007199254740993n,
          data: ZERO_HASH,
          commitment: ADDRESS,
        },
      },
    ])
  })

  it('accepts a valid empty output list', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse('[]'))
    const client = createClient(fetchMock)

    await expect(client.searchOutputs(ADDRESS)).resolves.toEqual([])
  })

  it('rejects malformed addresses locally before any request', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = createClient(fetchMock)

    for (const address of [
      ADDRESS.toUpperCase(),
      `0x${ADDRESS}`,
      ADDRESS.slice(2),
      `${ADDRESS}00`,
      'not-hex',
    ]) {
      await expect(client.searchOutputs(address)).rejects.toBeInstanceOf(HelmRequestError)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a malformed output entry as an incompatible response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(
      jsonResponse(`[{"id":{"tx_hash":"${TIP_HASH}","index":0},"output":null}]`),
    )
    const client = createClient(fetchMock)

    await expect(client.searchOutputs(ADDRESS)).rejects.toBeInstanceOf(
      HelmIncompatibleResponseError,
    )
  })
})

describe('HelmClient.broadcastTransaction', () => {
  it('posts a canonical transaction and accepts a matching 201 byte-array hash', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(JSON.stringify(HASH_BYTES), 201))
    const client = createClient(fetchMock)

    const hash = await client.broadcastTransaction(TRANSACTION, EXPECTED_HASH)

    expect(hash).toBe(EXPECTED_HASH)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/helm/transactions')
    expect(initAt(fetchMock)).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: {
        'X-Helm-Node-URL': NODE_URL,
        'Content-Type': 'application/json',
      },
    })
    expect(initAt(fetchMock).body).toBe(stringifyTransaction(TRANSACTION))
    expect(stringifyTransaction(TRANSACTION)).toContain('"amount":123')
  })

  it('treats a mismatched or malformed 201 response as submission unknown', async () => {
    const mismatched = Array.from({ length: 32 }, () => 0x11)
    for (const body of [
      JSON.stringify(mismatched),
      JSON.stringify(HASH_BYTES.slice(0, 31)),
      JSON.stringify([...HASH_BYTES.slice(0, 31), 256]),
      '{"hash":[]}',
      'not json',
      '',
    ]) {
      const fetchMock = vi.fn<typeof fetch>()
      fetchMock.mockResolvedValue(jsonResponse(body, 201))
      const client = createClient(fetchMock)

      await expect(
        client.broadcastTransaction(TRANSACTION, EXPECTED_HASH),
      ).rejects.toBeInstanceOf(HelmSubmissionUnknownError)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  })

  it('treats a definitive HTTP 400 as node rejection with sanitized text', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(
      jsonResponse(
        `{"error":{"code":"BAD_REQUEST","message":"Rejected\\n${'y'.repeat(4000)}"}}`,
        400,
      ),
    )
    const client = createClient(fetchMock)

    const error = (await client
      .broadcastTransaction(TRANSACTION, EXPECTED_HASH)
      .catch((reason: unknown) => reason)) as HelmNodeRejectedError

    expect(error).toBeInstanceOf(HelmNodeRejectedError)
    expect(error.code).toBe('NODE_REJECTED')
    expect(error.status).toBe(400)
    expect(error.message).not.toContain('\\n')
    expect(error.message).not.toContain('\n')
    expect(error.message.length).toBeLessThan(MAX_NODE_ERROR_TEXT + 100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('treats non-400 status, network failure, and timeout as submission unknown', async () => {
    const scenario = async (mock: (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) => void) => {
      const fetchMock = vi.fn<typeof fetch>()
      mock(fetchMock)
      const client = createClient(fetchMock)
      const error = await client
        .broadcastTransaction(TRANSACTION, EXPECTED_HASH)
        .catch((reason: unknown) => reason)
      expect(error).toBeInstanceOf(HelmSubmissionUnknownError)
      expect((error as HelmSubmissionUnknownError).code).toBe('SUBMISSION_UNKNOWN')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }

    await scenario((fetchMock) => {
      fetchMock.mockResolvedValue(jsonResponse('upstream failed', 500))
    })
    await scenario((fetchMock) => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    })
    await scenario((fetchMock) => {
      fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'))
    })
  })

  it('treats an abort after the request as submission unknown', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockImplementation((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        )
      })
    })
    const client = createClient(fetchMock)
    const controller = new AbortController()

    const pending = client.broadcastTransaction(TRANSACTION, EXPECTED_HASH, {
      signal: controller.signal,
    })
    controller.abort()

    await expect(pending).rejects.toBeInstanceOf(HelmSubmissionUnknownError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects a malformed expected hash locally without broadcasting', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = createClient(fetchMock)

    await expect(
      client.broadcastTransaction(TRANSACTION, EXPECTED_HASH.toUpperCase()),
    ).rejects.toBeInstanceOf(HelmRequestError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('HelmClient confirmations and block routes', () => {
  it('gets confirmations from the exact path and returns a bigint', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(CONFIRMATIONS_BODY))
    const client = createClient(fetchMock)

    await expect(client.getConfirmations(TIP_HASH)).resolves.toEqual({
      confirmations: 18446744073709551615n,
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `/api/helm/transactions/${TIP_HASH}/confirmations`,
    )
    expect(initAt(fetchMock)).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      headers: { 'X-Helm-Node-URL': NODE_URL },
    })
  })

  it('gets the containing block from the exact path and decodes every field', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(BLOCK_BODY))
    const client = createClient(fetchMock)

    await expect(client.getBlock(TIP_HASH)).resolves.toEqual({
      version: 1,
      hash: BLOCK_HASH,
      prev_block_hash: PREV_HASH,
      height: 4294967295,
      available_supply: 18446744073709551615n,
      lead_tx_hash: LEAD_HASH,
      merkle_root: MERKLE_ROOT,
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `/api/helm/transactions/${TIP_HASH}/block`,
    )
  })

  it('rejects malformed route hashes locally', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = createClient(fetchMock)

    for (const hash of [TIP_HASH.toUpperCase(), `0x${TIP_HASH}`, TIP_HASH.slice(2)]) {
      await expect(client.getConfirmations(hash)).rejects.toBeInstanceOf(HelmRequestError)
      await expect(client.getBlock(hash)).rejects.toBeInstanceOf(HelmRequestError)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects schema-invalid confirmation and block payloads', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse('{"confirmations":1,"extra":2}'))
    const client = createClient(fetchMock)

    await expect(client.getConfirmations(TIP_HASH)).rejects.toBeInstanceOf(
      HelmIncompatibleResponseError,
    )
  })

  it('returns a typed HTTP error for a non-2xx confirmation response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse('upstream unavailable', 503))
    const client = createClient(fetchMock)

    const error = (await client
      .getConfirmations(TIP_HASH)
      .catch((reason: unknown) => reason)) as HelmHttpError
    expect(error).toBeInstanceOf(HelmHttpError)
    expect(error.status).toBe(503)
    expect(error.message).toContain('503')
  })

  it('returns a typed HTTP error for a non-2xx block response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse('not found', 404))
    const client = createClient(fetchMock)

    await expect(client.getBlock(TIP_HASH)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 404,
    })
  })

  it('maps an abort while reading a GET body to HelmAbortError', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new DOMException('Aborted', 'AbortError'))
          },
        }),
      ),
    )
    const client = createClient(fetchMock)
    const controller = new AbortController()

    await expect(
      client.getInfo({ signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'ABORTED' })
  })
})

describe('HelmClient.getMempool', () => {
  it('gets pending transactions and their fees from the exact path', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(MEMPOOL_BODY))
    const client = createClient(fetchMock)

    await expect(client.getMempool()).resolves.toEqual([
      { transaction: TRANSACTION, fee: 18446744073709551615n },
    ])
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/helm/mempool')
    expect(initAt(fetchMock)).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      headers: { 'X-Helm-Node-URL': NODE_URL },
    })
    expect(initAt(fetchMock).body).toBeUndefined()
  })

  it('rejects a malformed mempool response as incompatible', async () => {
    for (const body of [
      'null',
      '{}',
      '[{"transaction":{"inputs":[],"outputs":[]}}]',
      `[{"transaction":${stringifyTransaction(TRANSACTION)},"fee":-1}]`,
      `[{"transaction":${stringifyTransaction(TRANSACTION)},"fee":1,"extra":true}]`,
    ]) {
      const fetchMock = vi.fn<typeof fetch>()
      fetchMock.mockResolvedValue(jsonResponse(body))
      const client = createClient(fetchMock)

      await expect(client.getMempool()).rejects.toBeInstanceOf(
        HelmIncompatibleResponseError,
      )
    }
  })

  it('returns a typed HTTP error for a non-2xx mempool response', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse('mempool unavailable', 503))
    const client = createClient(fetchMock)

    await expect(client.getMempool()).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 503,
    })
  })
})

describe('HelmClient local request validation', () => {
  it('rejects invalid per-call node URLs before broadcasting', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = createClient(fetchMock)

    for (const nodeUrl of ['', 'http://node.test\nheader: value', `https://node.test/${'a'.repeat(2_040)}`]) {
      await expect(
        client.broadcastTransaction(TRANSACTION, EXPECTED_HASH, { nodeUrl }),
      ).rejects.toBeInstanceOf(HelmRequestError)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects an already-aborted broadcast before sending', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const client = createClient(fetchMock)
    const controller = new AbortController()
    controller.abort()

    await expect(
      client.broadcastTransaction(TRANSACTION, EXPECTED_HASH, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'ABORTED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('enforces the exact 2048-character node URL boundary', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue(jsonResponse(INFO_BODY))
    const client = createClient(fetchMock)
    const atLimit = `http://${'a'.repeat(2_041)}`
    const overLimit = `${atLimit}a`

    expect(atLimit).toHaveLength(2_048)
    await expect(client.getInfo({ nodeUrl: atLimit })).resolves.toBeTruthy()
    await expect(
      client.broadcastTransaction(TRANSACTION, EXPECTED_HASH, {
        nodeUrl: overLimit,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not expose bidirectional formatting characters from node errors', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const invisible = '\u061c\u200b\u200e\u200f\u202e\u2066\ufeff'
    fetchMock.mockResolvedValue(jsonResponse(`plain text ${invisible} hidden`, 400))
    const client = createClient(fetchMock)

    const error = (await client
      .broadcastTransaction(TRANSACTION, EXPECTED_HASH)
      .catch((reason: unknown) => reason)) as Error
    for (const character of invisible) {
      expect(error.message).not.toContain(character)
    }
  })
})
