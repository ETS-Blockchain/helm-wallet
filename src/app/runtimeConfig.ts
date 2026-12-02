export interface DedicatedNodeConfig {
  name: string
  baseUrl: string
  networkLabel: string
}

export interface RuntimeConfig {
  dedicatedNode: DedicatedNodeConfig | null
}

export type RuntimeConfigErrorCode = 'CONFIG_REQUEST_FAILED' | 'CONFIG_INVALID'

export class RuntimeConfigError extends Error {
  readonly code: RuntimeConfigErrorCode

  constructor(
    message: string,
    code: RuntimeConfigErrorCode,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = 'RuntimeConfigError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredString(
  value: Record<string, unknown>,
  field: string,
): string {
  const candidate = value[field]
  if (typeof candidate !== 'string') {
    throw new RuntimeConfigError(
      `Runtime configuration field ${field} must be a string.`,
      'CONFIG_INVALID',
    )
  }
  const trimmed = candidate.trim()
  if (trimmed.length === 0) {
    throw new RuntimeConfigError(
      `Runtime configuration field ${field} must not be empty.`,
      'CONFIG_INVALID',
    )
  }
  if (trimmed.length > 2_048) {
    throw new RuntimeConfigError(
      `Runtime configuration field ${field} is too long.`,
      'CONFIG_INVALID',
    )
  }
  return trimmed
}

export function parseRuntimeConfig(value: unknown): RuntimeConfig {
  if (!isRecord(value)) {
    throw new RuntimeConfigError(
      'The runtime configuration response is not an object.',
      'CONFIG_INVALID',
    )
  }

  const dedicated = value.dedicatedNode
  if (dedicated === null) {
    return { dedicatedNode: null }
  }
  if (!isRecord(dedicated)) {
    throw new RuntimeConfigError(
      'The dedicated node configuration is invalid.',
      'CONFIG_INVALID',
    )
  }

  return {
    dedicatedNode: {
      name: requiredString(dedicated, 'name'),
      baseUrl: requiredString(dedicated, 'baseUrl').replace(/\/+$/u, ''),
      networkLabel: requiredString(dedicated, 'networkLabel'),
    },
  }
}

export interface LoadRuntimeConfigOptions {
  fetch?: typeof fetch
  signal?: AbortSignal
}

function isAbortFailure(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted === true) {
    return true
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

export async function loadRuntimeConfig(
  options: LoadRuntimeConfigOptions = {},
): Promise<RuntimeConfig> {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
  let response: Response
  try {
    response = await fetchImpl('/api/config', {
      method: 'GET',
      headers: { accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: options.signal,
    })
  } catch (error) {
    if (isAbortFailure(error, options.signal)) {
      throw new RuntimeConfigError(
        'The runtime configuration request was cancelled.',
        'CONFIG_REQUEST_FAILED',
        { cause: error },
      )
    }
    throw new RuntimeConfigError(
      'The runtime configuration could not be loaded.',
      'CONFIG_REQUEST_FAILED',
      { cause: error },
    )
  }

  if (!response.ok) {
    throw new RuntimeConfigError(
      `The runtime configuration request failed with HTTP ${response.status}.`,
      'CONFIG_REQUEST_FAILED',
    )
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    throw new RuntimeConfigError(
      'The runtime configuration response was not valid JSON.',
      'CONFIG_INVALID',
      { cause: error },
    )
  }

  return parseRuntimeConfig(body)
}

export function runtimeConfigErrorMessage(error: unknown): string {
  if (error instanceof RuntimeConfigError) {
    return error.message
  }
  return 'The runtime configuration could not be loaded.'
}
