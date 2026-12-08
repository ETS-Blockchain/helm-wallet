import {
  HelmAbortError,
  HelmHttpError,
  HelmIncompatibleResponseError,
  HelmNodeRejectedError,
  HelmRequestError,
  HelmSubmissionUnknownError,
  HelmTransportError,
  sanitizeNodeErrorText,
} from './errors'
import { assertWireHex } from './hex'
import {
  parseJson,
  parseMempoolEntries,
  parseOutputEntries,
  stringifyJson,
  stringifyTransaction,
} from './json'
import {
  parseBlockSummary,
  parseConfirmations,
  parseNodeInfo,
  parseTransactionHashBytes,
} from './schemas'
import type { BlockSummary, Confirmations, NodeInfo } from './schemas'
import type { Hex32, MempoolEntry, OutputEntry, Transaction } from './types'

export interface HelmRequestOptions {
  signal?: AbortSignal
  /** Overrides the construction-time node URL for this request only. */
  nodeUrl?: string
}

export interface HelmClientOptions {
  nodeUrl: string
  fetch?: typeof fetch
}

const INFO_PATH = '/api/helm/info'
const OUTPUT_SEARCH_PATH = '/api/helm/outputs/search'
const TRANSACTIONS_PATH = '/api/helm/transactions'
const MEMPOOL_PATH = '/api/helm/mempool'

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function containsControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      return true
    }
  }
  return false
}

function normalizeNodeUrl(value: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HelmRequestError('A Helm node URL is required')
  }
  const normalized = value.trim()
  if (normalized.length > 2_048) {
    throw new HelmRequestError('A Helm node URL must not exceed 2048 characters')
  }
  if (containsControlCharacter(normalized)) {
    throw new HelmRequestError('A Helm node URL must not contain control characters')
  }
  return normalized
}

function normalizeWireHash(value: string, label: string): Hex32 {
  try {
    return assertWireHex(value, 32, label)
  } catch (error) {
    throw new HelmRequestError(
      `${label} must be exactly 64 lowercase hexadecimal characters`,
      { cause: error },
    )
  }
}

function incompatibleResponse(
  label: string,
  error: unknown,
): HelmIncompatibleResponseError {
  if (error instanceof HelmIncompatibleResponseError) {
    return error
  }
  const detail = error instanceof Error ? sanitizeNodeErrorText(error.message) : ''
  return new HelmIncompatibleResponseError(
    detail ? `${label} response is incompatible: ${detail}` : `${label} response is incompatible`,
    { cause: error },
  )
}

function isAbortFailure(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) {
    return true
  }
  if (typeof error !== 'object' || error === null) {
    return false
  }
  return (error as { name?: unknown }).name === 'AbortError'
}

function extractNodeErrorText(text: string): string {
  let parsed: unknown
  try {
    parsed = parseJson(text)
  } catch {
    return sanitizeNodeErrorText(text)
  }

  if (!isRecord(parsed)) {
    return typeof parsed === 'string' ? sanitizeNodeErrorText(parsed) : ''
  }

  if (isRecord(parsed.error)) {
    if (typeof parsed.error.message === 'string') {
      return sanitizeNodeErrorText(parsed.error.message)
    }
    if (typeof parsed.error.code === 'string') {
      return sanitizeNodeErrorText(parsed.error.code)
    }
  }
  if (typeof parsed.error === 'string') {
    return sanitizeNodeErrorText(parsed.error)
  }
  if (typeof parsed.message === 'string') {
    return sanitizeNodeErrorText(parsed.message)
  }
  return ''
}

async function readText(
  response: Response,
  signal?: AbortSignal,
): Promise<string> {
  try {
    return await response.text()
  } catch (error) {
    if (isAbortFailure(error, signal)) {
      throw new HelmAbortError('The Helm node request was aborted', { cause: error })
    }
    throw new HelmTransportError('The Helm node response could not be read', {
      cause: error,
    })
  }
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    return extractNodeErrorText(await response.text())
  } catch {
    return ''
  }
}

async function httpError(response: Response): Promise<HelmHttpError> {
  const detail = await readErrorDetail(response)
  return new HelmHttpError(
    response.status,
    `Helm node returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
  )
}

async function decodeResponse<T>(
  response: Response,
  decoder: (text: string) => T,
  label: string,
  signal?: AbortSignal,
): Promise<T> {
  const text = await readText(response, signal)
  try {
    return decoder(text)
  } catch (error) {
    throw incompatibleResponse(label, error)
  }
}

export class HelmClient {
  private readonly nodeUrl: string
  private readonly fetchImpl: typeof fetch

  constructor(options: HelmClientOptions) {
    this.nodeUrl = normalizeNodeUrl(options.nodeUrl)
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
  }

  private async request(
    path: string,
    method: 'GET' | 'POST',
    options: HelmRequestOptions,
    body?: string,
  ): Promise<Response> {
    const nodeUrl = normalizeNodeUrl(options.nodeUrl ?? this.nodeUrl)
    const headers: Record<string, string> = {
      'X-Helm-Node-URL': nodeUrl,
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }

    const init: RequestInit = {
      method,
      headers,
      credentials: 'omit',
      redirect: 'error',
    }
    if (body !== undefined) {
      init.body = body
    }
    if (options.signal !== undefined) {
      init.signal = options.signal
    }

    try {
      return await this.fetchImpl(path, init)
    } catch (error) {
      if (isAbortFailure(error, options.signal)) {
        throw new HelmAbortError('The Helm node request was aborted', { cause: error })
      }
      throw new HelmTransportError('The Helm node could not be reached', {
        cause: error,
      })
    }
  }

  async getInfo(options: HelmRequestOptions = {}): Promise<NodeInfo> {
    const response = await this.request(INFO_PATH, 'GET', options)
    if (!response.ok) {
      throw await httpError(response)
    }
    return decodeResponse(response, parseNodeInfo, 'NodeInfo', options.signal)
  }

  async searchOutputs(
    address: string,
    options: HelmRequestOptions = {},
  ): Promise<OutputEntry[]> {
    const normalizedAddress = normalizeWireHash(address, 'address')
    const body = stringifyJson({ Addresses: [normalizedAddress] })
    const response = await this.request(
      OUTPUT_SEARCH_PATH,
      'POST',
      options,
      body,
    )
    if (!response.ok) {
      throw await httpError(response)
    }
    return decodeResponse(
      response,
      parseOutputEntries,
      'output search',
      options.signal,
    )
  }

  /**
   * Submits exactly one signed transaction. Only a 201 with the expected hash
   * is success. A 400 is a definitive rejection; every other failure after the
   * request was created is ambiguous and must be persisted as submission_unknown.
   */
  async broadcastTransaction(
    transaction: Transaction,
    expectedHash: Hex32,
    options: HelmRequestOptions = {},
  ): Promise<Hex32> {
    const localHash = normalizeWireHash(expectedHash, 'expected transaction hash')
    let body: string
    try {
      body = stringifyTransaction(transaction)
    } catch (error) {
      throw new HelmRequestError('The transaction could not be encoded for submission', {
        cause: error,
      })
    }

    if (options.signal?.aborted === true) {
      throw new HelmAbortError('The Helm node request was aborted')
    }

    let response: Response
    try {
      response = await this.request(
        TRANSACTIONS_PATH,
        'POST',
        options,
        body,
      )
    } catch (error) {
      if (error instanceof HelmRequestError) {
        throw error
      }
      throw new HelmSubmissionUnknownError(
        'The transaction submission outcome is unknown because no definitive response was received',
        { cause: error },
      )
    }

    if (response.status === 400) {
      const detail = await readErrorDetail(response)
      throw new HelmNodeRejectedError(
        `Helm node rejected the transaction (HTTP 400)${detail ? `: ${detail}` : ''}`,
      )
    }

    if (response.status !== 201) {
      throw new HelmSubmissionUnknownError(
        `The transaction submission outcome is unknown because the node returned HTTP ${response.status}`,
      )
    }

    let text: string
    try {
      text = await response.text()
    } catch (error) {
      throw new HelmSubmissionUnknownError(
        'The transaction submission outcome is unknown because the success response could not be read',
        { cause: error },
      )
    }

    let returnedHash: Hex32
    try {
      returnedHash = parseTransactionHashBytes(text)
    } catch (error) {
      throw new HelmSubmissionUnknownError(
        'The transaction submission outcome is unknown because the success response was malformed',
        { cause: error },
      )
    }

    if (returnedHash !== localHash) {
      throw new HelmSubmissionUnknownError(
        'The transaction submission outcome is unknown because the node returned a different hash',
      )
    }

    return returnedHash
  }

  async getConfirmations(
    hash: Hex32,
    options: HelmRequestOptions = {},
  ): Promise<Confirmations> {
    const normalizedHash = normalizeWireHash(hash, 'transaction hash')
    const response = await this.request(
      `${TRANSACTIONS_PATH}/${normalizedHash}/confirmations`,
      'GET',
      options,
    )
    if (!response.ok) {
      throw await httpError(response)
    }
    return decodeResponse(
      response,
      parseConfirmations,
      'confirmations',
      options.signal,
    )
  }

  async getBlock(
    hash: Hex32,
    options: HelmRequestOptions = {},
  ): Promise<BlockSummary> {
    const normalizedHash = normalizeWireHash(hash, 'transaction hash')
    const response = await this.request(
      `${TRANSACTIONS_PATH}/${normalizedHash}/block`,
      'GET',
      options,
    )
    if (!response.ok) {
      throw await httpError(response)
    }
    return decodeResponse(
      response,
      parseBlockSummary,
      'block summary',
      options.signal,
    )
  }

  /**
   * Lists transactions waiting in the node mempool. Entries are unordered and
   * include the transaction payload plus the fee it pays.
   */
  async getMempool(options: HelmRequestOptions = {}): Promise<MempoolEntry[]> {
    const response = await this.request(MEMPOOL_PATH, 'GET', options)
    if (!response.ok) {
      throw await httpError(response)
    }
    return decodeResponse(
      response,
      parseMempoolEntries,
      'mempool',
      options.signal,
    )
  }
}
