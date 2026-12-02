import { isLosslessNumber } from 'lossless-json'

import { HelmIncompatibleResponseError } from './errors'
import { assertWireHex, toHex } from './hex'
import { parseJson, parseU64 } from './json'
import type { Hex32 } from './types'

export interface NodeInfo {
  tip_hash: Hex32
  tip_height: bigint
  available_supply: bigint
  public_key: Hex32
  peers: string[]
  cummulative_difficulty: Hex32
}

export interface Confirmations {
  confirmations: bigint
}

export interface BlockSummary {
  version: number
  hash: Hex32
  prev_block_hash: Hex32
  height: number
  available_supply: bigint
  lead_tx_hash: Hex32
  merkle_root: Hex32
}

type JsonRecord = Record<string, unknown>

const MAX_U8 = 255n
const MAX_U32 = 4294967295n
const NODE_INFO_KEYS = [
  'tip_hash',
  'tip_height',
  'available_supply',
  'public_key',
  'peers',
  'cummulative_difficulty',
] as const
const CONFIRMATIONS_KEYS = ['confirmations'] as const
const BLOCK_SUMMARY_KEYS = [
  'version',
  'hash',
  'prev_block_hash',
  'height',
  'available_supply',
  'lead_tx_hash',
  'merkle_root',
] as const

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

function decodeU8(value: unknown, label: string): number {
  return decodeBoundedInteger(value, label, MAX_U8, 'an unsigned byte')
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

export function decodeConfirmations(value: unknown): Confirmations {
  const record = decodeObject(value, 'confirmations response')
  assertExactKeys(record, CONFIRMATIONS_KEYS, 'confirmations response')
  return {
    confirmations: decodeU64(
      record.confirmations,
      'confirmations response.confirmations',
    ),
  }
}

export function parseConfirmations(text: string): Confirmations {
  try {
    return decodeConfirmations(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('confirmations response', error)
  }
}

export function decodeBlockSummary(value: unknown): BlockSummary {
  const record = decodeObject(value, 'block summary')
  assertExactKeys(record, BLOCK_SUMMARY_KEYS, 'block summary')
  return {
    version: decodeU8(record.version, 'block summary.version'),
    hash: decodeHash(record.hash, 'block summary.hash'),
    prev_block_hash: decodeHash(
      record.prev_block_hash,
      'block summary.prev_block_hash',
    ),
    height: decodeU32(record.height, 'block summary.height'),
    available_supply: decodeU64(
      record.available_supply,
      'block summary.available_supply',
    ),
    lead_tx_hash: decodeHash(record.lead_tx_hash, 'block summary.lead_tx_hash'),
    merkle_root: decodeHash(record.merkle_root, 'block summary.merkle_root'),
  }
}

export function parseBlockSummary(text: string): BlockSummary {
  try {
    return decodeBlockSummary(parseJson(text))
  } catch (error) {
    throw error instanceof HelmIncompatibleResponseError
      ? error
      : incompatible('block summary response', error)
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
