import { isLosslessNumber } from 'lossless-json'

import {
  HelmIncompatibleResponseError,
  sanitizeNodeErrorText,
} from './errors'
import { assertWireHex, toHex } from './hex'
import { parseJson, parseU64 } from './json'
import type {
  FeeEstimate,
  HealthStatus,
  Hex32,
  TransactionStatus,
  TransactionStatusCode,
} from './types'

export interface NodeInfo {
  tip_hash: Hex32
  tip_height: bigint
  available_supply: bigint
  public_key: Hex32
  peers: string[]
  cummulative_difficulty: Hex32
}

type JsonRecord = Record<string, unknown>

const MAX_U32 = 4294967295n
const NODE_INFO_KEYS = [
  'tip_hash',
  'tip_height',
  'available_supply',
  'public_key',
  'peers',
  'cummulative_difficulty',
] as const
const HEALTH_STATUS_KEYS = [
  'status',
  'syncing',
  'needs_reindex',
  'tip_height',
  'tip_hash',
] as const
const TRANSACTION_STATUS_KEYS = [
  'tx_hash',
  'status',
  'confirmations',
  'block_hash',
  'height',
  'fee',
  'vsize',
] as const
const FEE_ESTIMATE_KEYS = [
  'mempool_size',
  'mempool_vsize',
  'min_fee_rate',
  'median_fee_rate',
  'max_fee_rate',
  'suggested_fee_rate',
  'suggested_fee',
] as const
const NODE_ERROR_KEYS = ['code', 'message', 'details', 'request_id'] as const
const TRANSACTION_STATUS_CODES: ReadonlySet<string> = new Set([
  'pending',
  'confirmed',
  'orphaned',
  'unknown',
])

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertExactKeys(
  value: JsonRecord,
  keys: readonly string[],
  label: string,
): void {
  const actual = Object.keys(value).sort()
  const expected = [...keys].sort()
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    throw new HelmIncompatibleResponseError(
      `${label} has missing or unexpected fields`,
    )
  }
}

function incompatible(label: string, error: unknown): HelmIncompatibleResponseError {
  return new HelmIncompatibleResponseError(
    `${label} does not match the pinned Helm node API`,
    { cause: error },
  )
}

function decodeObject(value: unknown, label: string): JsonRecord {
  if (!isRecord(value)) {
    throw new HelmIncompatibleResponseError(`${label} must be an object`)
  }
  return value
}

function decodeHash(value: unknown, label: string): Hex32 {
  if (typeof value !== 'string') {
    throw new HelmIncompatibleResponseError(
      `${label} must be a 32-byte hexadecimal value`,
    )
  }
  try {
    return assertWireHex(value, 32, label)
  } catch (error) {
    throw incompatible(
      `${label} must be exactly 64 lowercase hexadecimal characters`,
      error,
    )
  }
}

function decodeU64(value: unknown, label: string): bigint {
  try {
    return parseU64(value, label)
  } catch (error) {
    throw incompatible(`${label} must be an unsigned 64-bit integer`, error)
  }
}

function decodeBoundedInteger(
  value: unknown,
  label: string,
  maximum: bigint,
  description: string,
): number {
  let parsed: bigint
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new HelmIncompatibleResponseError(`${label} must be ${description}`)
    }
    parsed = BigInt(value)
  } else {
    parsed = decodeU64(value, label)
  }

  if (parsed < 0n || parsed > maximum) {
    throw new HelmIncompatibleResponseError(`${label} must be ${description}`)
  }
  return Number(parsed)
}

function decodeU32(value: unknown, label: string): number {
  return decodeBoundedInteger(
    value,
    label,
    MAX_U32,
    'an unsigned 32-bit integer',
  )
}

function decodePeers(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((peer) => typeof peer !== 'string')) {
    throw new HelmIncompatibleResponseError('peers must be an array of strings')
  }
  return [...value]
}

function decodeBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') {
    throw new HelmIncompatibleResponseError(`${label} must be a boolean`)
  }
  return value
}

function decodeOptionalHash(value: unknown, label: string): Hex32 | null {
  return value === null ? null : decodeHash(value, label)
}

function decodeOptionalU32(value: unknown, label: string): number | null {
  return value === null ? null : decodeU32(value, label)
}

function decodeOptionalU64(value: unknown, label: string): bigint | null {
  return value === null ? null : decodeU64(value, label)
}

function decodeUsize(value: unknown, label: string): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new HelmIncompatibleResponseError(
        `${label} must be a non-negative integer`,
      )
    }
    return value
  }
  const parsed = decodeU64(value, label)
  if (parsed > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new HelmIncompatibleResponseError(
      `${label} must be a non-negative safe integer`,
    )
  }
  return Number(parsed)
}

function decodeRate(value: unknown, label: string): number {
  let parsed: number
  if (isLosslessNumber(value)) {
    const token = value.toString()
    if (
      !/^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/u.test(token)
    ) {
      throw new HelmIncompatibleResponseError(
        `${label} must be a non-negative finite number`,
      )
    }
    parsed = Number(token)
  } else if (typeof value === 'number') {
    parsed = value
  } else {
    throw new HelmIncompatibleResponseError(
      `${label} must be a non-negative finite number`,
    )
  }

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new HelmIncompatibleResponseError(
      `${label} must be a non-negative finite number`,
    )
  }
  return parsed
}

function decodeByte(value: unknown, index: number): number {
  if (isLosslessNumber(value)) {
    const token = value.toString()
    if (token.length > 3 || !/^(0|[1-9][0-9]*)$/.test(token)) {
      throw new HelmIncompatibleResponseError(
        `transaction hash byte ${index} must be an unsigned byte`,
      )
    }
    const parsed = Number(token)
    if (parsed > 255) {
      throw new HelmIncompatibleResponseError(
        `transaction hash byte ${index} must be an unsigned byte`,
      )
    }
    return parsed
  }

  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255) {
    return value
  }

  throw new HelmIncompatibleResponseError(
    `transaction hash byte ${index} must be an unsigned byte`,
  )
}

export function decodeNodeInfo(value: unknown): NodeInfo {
  const record = decodeObject(value, 'NodeInfo')
  assertExactKeys(record, NODE_INFO_KEYS, 'NodeInfo')
  return {
    tip_hash: decodeHash(record.tip_hash, 'NodeInfo.tip_hash'),
    tip_height: decodeU64(record.tip_height, 'NodeInfo.tip_height'),
    available_supply: decodeU64(
      record.available_supply,
      'NodeInfo.available_supply',
    ),
    public_key: decodeHash(record.public_key, 'NodeInfo.public_key'),
    peers: decodePeers(record.peers),
    cummulative_difficulty: decodeHash(
      record.cummulative_difficulty,
      'NodeInfo.cummulative_difficulty',
    ),
  }
}

export function parseNodeInfo(text: string): NodeInfo {
  try {
    return decodeNodeInfo(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('NodeInfo response', error)
  }
}

/**
 * Decodes the pinned node's transaction-submission success body: exactly 32
 * JSON byte values. Amounts never appear in this response.
 */
export function parseTransactionHashBytes(text: string): Hex32 {
  try {
    const value = parseJson(text)
    if (!Array.isArray(value) || value.length !== 32) {
      throw new HelmIncompatibleResponseError(
        'transaction acceptance response must contain exactly 32 bytes',
      )
    }
    const bytes = Uint8Array.from(value.map(decodeByte))
    return toHex(bytes)
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('transaction acceptance response', error)
  }
}

export function decodeHealthStatus(value: unknown): HealthStatus {
  const record = decodeObject(value, 'HealthStatus')
  assertExactKeys(record, HEALTH_STATUS_KEYS, 'HealthStatus')
  if (record.status !== 'ok' && record.status !== 'reindex_required') {
    throw new HelmIncompatibleResponseError(
      'HealthStatus.status must be ok or reindex_required',
    )
  }
  return {
    status: record.status,
    syncing: decodeBoolean(record.syncing, 'HealthStatus.syncing'),
    needs_reindex: decodeBoolean(
      record.needs_reindex,
      'HealthStatus.needs_reindex',
    ),
    tip_height: decodeU32(record.tip_height, 'HealthStatus.tip_height'),
    tip_hash: decodeOptionalHash(record.tip_hash, 'HealthStatus.tip_hash'),
  }
}

export function parseHealthStatus(text: string): HealthStatus {
  try {
    return decodeHealthStatus(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('HealthStatus response', error)
  }
}

export function decodeTransactionStatus(value: unknown): TransactionStatus {
  const record = decodeObject(value, 'TransactionStatus')
  assertExactKeys(record, TRANSACTION_STATUS_KEYS, 'TransactionStatus')
  if (
    typeof record.status !== 'string' ||
    !TRANSACTION_STATUS_CODES.has(record.status)
  ) {
    throw new HelmIncompatibleResponseError(
      'TransactionStatus.status is not a canonical status',
    )
  }
  return {
    tx_hash: decodeHash(record.tx_hash, 'TransactionStatus.tx_hash'),
    status: record.status as TransactionStatusCode,
    confirmations: decodeU64(
      record.confirmations,
      'TransactionStatus.confirmations',
    ),
    block_hash: decodeOptionalHash(
      record.block_hash,
      'TransactionStatus.block_hash',
    ),
    height: decodeOptionalU32(record.height, 'TransactionStatus.height'),
    fee: decodeOptionalU64(record.fee, 'TransactionStatus.fee'),
    vsize: decodeOptionalU64(record.vsize, 'TransactionStatus.vsize'),
  }
}

export function parseTransactionStatus(text: string): TransactionStatus {
  try {
    return decodeTransactionStatus(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('TransactionStatus response', error)
  }
}

export function decodeFeeEstimate(value: unknown): FeeEstimate {
  const record = decodeObject(value, 'FeeEstimate')
  assertExactKeys(record, FEE_ESTIMATE_KEYS, 'FeeEstimate')
  return {
    mempool_size: decodeUsize(record.mempool_size, 'FeeEstimate.mempool_size'),
    mempool_vsize: decodeU64(
      record.mempool_vsize,
      'FeeEstimate.mempool_vsize',
    ),
    min_fee_rate: decodeRate(record.min_fee_rate, 'FeeEstimate.min_fee_rate'),
    median_fee_rate: decodeRate(
      record.median_fee_rate,
      'FeeEstimate.median_fee_rate',
    ),
    max_fee_rate: decodeRate(record.max_fee_rate, 'FeeEstimate.max_fee_rate'),
    suggested_fee_rate: decodeRate(
      record.suggested_fee_rate,
      'FeeEstimate.suggested_fee_rate',
    ),
    suggested_fee: decodeOptionalU64(
      record.suggested_fee,
      'FeeEstimate.suggested_fee',
    ),
  }
}

export function parseFeeEstimate(text: string): FeeEstimate {
  try {
    return decodeFeeEstimate(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('FeeEstimate response', error)
  }
}

/** The flat error body returned by every failed node request. */
export interface NodeErrorEnvelope {
  code: string
  message: string
  details: unknown
  requestId: string
}

export function decodeNodeErrorEnvelope(value: unknown): NodeErrorEnvelope {
  const record = decodeObject(value, 'node error')
  const allowed = new Set<string>(NODE_ERROR_KEYS)
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new HelmIncompatibleResponseError(
        'node error has missing or unexpected fields',
      )
    }
  }
  if (
    typeof record.code !== 'string' ||
    record.code.length === 0 ||
    record.code.length > 128
  ) {
    throw new HelmIncompatibleResponseError(
      'node error.code must be a bounded string',
    )
  }
  if (typeof record.message !== 'string') {
    throw new HelmIncompatibleResponseError('node error.message must be a string')
  }
  const requestId = record.request_id ?? ''
  if (typeof requestId !== 'string' || requestId.length > 256) {
    throw new HelmIncompatibleResponseError(
      'node error.request_id must be a bounded string',
    )
  }
  return {
    code: record.code,
    message: sanitizeNodeErrorText(record.message),
    details: record.details ?? null,
    requestId,
  }
}

export function parseNodeErrorEnvelope(text: string): NodeErrorEnvelope {
  try {
    return decodeNodeErrorEnvelope(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('node error response', error)
  }
}
