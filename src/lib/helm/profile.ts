import type { NodeProfile } from './types'

/** Every failure raised while normalizing a profile or planning a payment. */
export type PaymentErrorCode =
  | 'INVALID_PLAN'
  | 'INVALID_PROFILE'
  | 'INVALID_ACCOUNT_ID'
  | 'INVALID_ADDRESS'
  | 'INVALID_AMOUNT'
  | 'INVALID_UTXOS'
  | 'INVALID_UTXO'
  | 'DUPLICATE_UTXO'
  | 'UNSUPPORTED_OUTPUT_VERSION'
  | 'NONZERO_OUTPUT_DATA'
  | 'NON_OWNED_UTXO'
  | 'TOO_MANY_INPUTS'
  | 'INSUFFICIENT_FUNDS'
  | 'AGGREGATE_OVERFLOW'
  | 'INVALID_FINGERPRINT'
  | 'CRYPTO_UNAVAILABLE'

export class PaymentError extends Error {
  readonly code: PaymentErrorCode

  constructor(message: string, code: PaymentErrorCode) {
    super(message)
    this.name = 'PaymentError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function profileError(message: string): PaymentError {
  return new PaymentError(message, 'INVALID_PROFILE')
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw profileError(`node profile ${label} must be a non-empty string`)
  }
  return value
}

/**
 * Returns a fresh profile with the display fields normalized for planning and
 * fingerprinting. The generated id and the dedicated flag are preserved.
 */
export function normalizeNodeProfile(profile: NodeProfile): NodeProfile {
  if (!isRecord(profile)) {
    throw profileError('node profile must be an object')
  }

  const id = requiredString(profile.id, 'id')
  if (typeof profile.dedicated !== 'boolean') {
    throw profileError('node profile dedicated must be a boolean')
  }

  const name = requiredString(profile.name, 'name').trim().normalize('NFC')
  const networkLabel = requiredString(profile.networkLabel, 'network label')
    .trim()
    .normalize('NFC')
  const baseUrl = requiredString(profile.baseUrl, 'base URL')
    .trim()
    .normalize('NFC')
    .replace(/\/+$/, '')

  if (baseUrl.length === 0) {
    throw profileError('node profile base URL must not be empty after trimming')
  }

  return {
    id,
    name,
    baseUrl,
    networkLabel,
    dedicated: profile.dedicated,
  }
}

/** Convenience alias for callers that already know the value is a node profile. */
export const normalizeProfile = normalizeNodeProfile
