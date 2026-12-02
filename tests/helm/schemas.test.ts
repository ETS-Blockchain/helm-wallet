import { describe, expect, it } from 'vitest'

import { HelmIncompatibleResponseError } from '../../src/lib/helm/errors'
import {
  decodeBlockSummary,
  decodeConfirmations,
  decodeNodeInfo,
  parseBlockSummary,
  parseConfirmations,
  parseNodeInfo,
  parseTransactionHashBytes,
} from '../../src/lib/helm/schemas'

const TIP_HASH = 'ab'.repeat(32)
const BLOCK_HASH = 'cd'.repeat(32)
const PREV_HASH = 'ef'.repeat(32)
const LEAD_HASH = '12'.repeat(32)
const MERKLE_ROOT = '34'.repeat(32)
const PUBLIC_KEY = '56'.repeat(32)
const DIFFICULTY = '7a'.repeat(32)

function objectBody(fields: Record<string, string>): string {
  return `{${Object.entries(fields)
    .map(([key, value]) => `"${key}":${value}`)
    .join(',')}}`
}

function infoFields(overrides: Record<string, string> = {}, omit: string[] = []): Record<string, string> {
  const fields: Record<string, string> = {
    tip_hash: `"${TIP_HASH}"`,
    tip_height: '1',
    available_supply: '2',
    public_key: `"${PUBLIC_KEY}"`,
    peers: '["127.0.0.1:3333"]',
    cummulative_difficulty: `"${DIFFICULTY}"`,
    ...overrides,
  }
  for (const key of omit) {
    delete fields[key]
  }
  return fields
}

function blockFields(overrides: Record<string, string> = {}, omit: string[] = []): Record<string, string> {
  const fields: Record<string, string> = {
    version: '1',
    hash: `"${BLOCK_HASH}"`,
    prev_block_hash: `"${PREV_HASH}"`,
    height: '4294967295',
    available_supply: '18446744073709551615',
    lead_tx_hash: `"${LEAD_HASH}"`,
    merkle_root: `"${MERKLE_ROOT}"`,
    ...overrides,
  }
  for (const key of omit) {
    delete fields[key]
  }
  return fields
}

describe('NodeInfo schema', () => {
  it('decodes every required field and preserves full u64 values as bigint', () => {
    const info = parseNodeInfo(
      objectBody(
        infoFields({
          tip_height: '9007199254740993',
          available_supply: '18446744073709551615',
        }),
      ),
    )

    expect(info).toEqual({
      tip_hash: TIP_HASH,
      tip_height: 9007199254740993n,
      available_supply: 18446744073709551615n,
      public_key: PUBLIC_KEY,
      peers: ['127.0.0.1:3333'],
      cummulative_difficulty: DIFFICULTY,
    })
  })

  it('accepts a direct decoded value', () => {
    const info = decodeNodeInfo({
      tip_hash: TIP_HASH,
      tip_height: 3n,
      available_supply: 4n,
      public_key: PUBLIC_KEY,
      peers: [],
      cummulative_difficulty: DIFFICULTY,
    })

    expect(info.tip_height).toBe(3n)
    expect(info.available_supply).toBe(4n)
    expect(info.peers).toEqual([])
  })

  it('rejects missing and extra fields', () => {
    expect(() => parseNodeInfo(objectBody(infoFields({}, ['peers'])))).toThrow(
      HelmIncompatibleResponseError,
    )
    expect(() => parseNodeInfo(objectBody(infoFields({ extra: '1' })))).toThrow(
      HelmIncompatibleResponseError,
    )
  })

  it('rejects malformed hashes and public keys', () => {
    const cases = [
      infoFields({ tip_hash: `"${TIP_HASH.toUpperCase()}"` }),
      infoFields({ tip_hash: `"0x${TIP_HASH}"` }),
      infoFields({ tip_hash: `"${TIP_HASH.slice(2)}"` }),
      infoFields({ public_key: `"${PUBLIC_KEY.slice(2)}"` }),
      infoFields({ cummulative_difficulty: `"${DIFFICULTY.toUpperCase()}"` }),
    ]

    for (const fields of cases) {
      expect(() => parseNodeInfo(objectBody(fields))).toThrow(HelmIncompatibleResponseError)
    }
  })

  it('rejects invalid u64 values without precision loss', () => {
    const cases = [
      infoFields({ tip_height: '"1"' }),
      infoFields({ tip_height: '-1' }),
      infoFields({ tip_height: '1.5' }),
      infoFields({ tip_height: '18446744073709551616' }),
      infoFields({ available_supply: '9007199254740993.5' }),
    ]

    for (const fields of cases) {
      expect(() => parseNodeInfo(objectBody(fields))).toThrow(HelmIncompatibleResponseError)
    }
  })

  it('requires peers to be an array of strings', () => {
    expect(() => parseNodeInfo(objectBody(infoFields({ peers: '"[]"' })))).toThrow(
      HelmIncompatibleResponseError,
    )
    expect(() => parseNodeInfo(objectBody(infoFields({ peers: '[1]' })))).toThrow(
      HelmIncompatibleResponseError,
    )
  })

  it('rejects invalid JSON as an incompatible response', () => {
    expect(() => parseNodeInfo('{')).toThrow(HelmIncompatibleResponseError)
    expect(() => parseNodeInfo('null')).toThrow(HelmIncompatibleResponseError)
  })
})

describe('Confirmations schema', () => {
  it('decodes the unsigned 64-bit confirmation count', () => {
    expect(parseConfirmations('{"confirmations":18446744073709551615}')).toEqual({
      confirmations: 18446744073709551615n,
    })
    expect(decodeConfirmations({ confirmations: 7n })).toEqual({ confirmations: 7n })
  })

  it('rejects missing, extra, and invalid confirmation fields', () => {
    for (const body of [
      '{}',
      '{"confirmations":1,"extra":2}',
      '{"confirmations":"1"}',
      '{"confirmations":-1}',
      '{"confirmations":1.5}',
      '{"confirmations":18446744073709551616}',
      '[]',
      'not json',
    ]) {
      expect(() => parseConfirmations(body)).toThrow(HelmIncompatibleResponseError)
    }
  })
})

describe('BlockSummary schema', () => {
  it('decodes hashes, u32 height, and full available supply', () => {
    expect(parseBlockSummary(objectBody(blockFields()))).toEqual({
      version: 1,
      hash: BLOCK_HASH,
      prev_block_hash: PREV_HASH,
      height: 4294967295,
      available_supply: 18446744073709551615n,
      lead_tx_hash: LEAD_HASH,
      merkle_root: MERKLE_ROOT,
    })
  })

  it('decodes a direct domain value with a full bigint supply', () => {
    expect(
      decodeBlockSummary({
        version: 1,
        hash: BLOCK_HASH,
        prev_block_hash: PREV_HASH,
        height: 4294967295,
        available_supply: 18446744073709551615n,
        lead_tx_hash: LEAD_HASH,
        merkle_root: MERKLE_ROOT,
      }),
    ).toEqual({
      version: 1,
      hash: BLOCK_HASH,
      prev_block_hash: PREV_HASH,
      height: 4294967295,
      available_supply: 18446744073709551615n,
      lead_tx_hash: LEAD_HASH,
      merkle_root: MERKLE_ROOT,
    })
  })

  it('rejects missing and extra fields', () => {
    expect(() => parseBlockSummary(objectBody(blockFields({}, ['merkle_root'])))).toThrow(
      HelmIncompatibleResponseError,
    )
    expect(() => parseBlockSummary(objectBody(blockFields({ other: '1' })))).toThrow(
      HelmIncompatibleResponseError,
    )
  })

  it('rejects an out-of-range or non-integer height', () => {
    for (const height of ['-1', '4294967296', '1.5', '"1"']) {
      expect(() => parseBlockSummary(objectBody(blockFields({ height })))).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })

  it('requires an unsigned byte block version', () => {
    expect(parseBlockSummary(objectBody(blockFields({ version: '255' }))).version).toBe(255)
    for (const version of ['-1', '256', '1.5', '"1"']) {
      expect(() => parseBlockSummary(objectBody(blockFields({ version })))).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })

  it('rejects malformed hash fields', () => {
    for (const fields of [
      blockFields({ hash: `"${BLOCK_HASH.toUpperCase()}"` }),
      blockFields({ prev_block_hash: `"${PREV_HASH.slice(2)}"` }),
      blockFields({ lead_tx_hash: `"0x${LEAD_HASH}"` }),
      blockFields({ merkle_root: `"${MERKLE_ROOT}00"` }),
    ]) {
      expect(() => parseBlockSummary(objectBody(fields))).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })
})

describe('transaction hash byte array schema', () => {
  const bytes = Array.from({ length: 32 }, (_, index) => index)

  it('normalizes a 32-element byte array to lowercase hexadecimal', () => {
    expect(parseTransactionHashBytes(JSON.stringify(bytes))).toBe(
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
    )
  })

  it('requires exactly 32 byte values in the unsigned byte range', () => {
    for (const body of [
      JSON.stringify(bytes.slice(0, 31)),
      JSON.stringify([...bytes, 0]),
      JSON.stringify([...bytes.slice(0, 31), 256]),
      JSON.stringify([...bytes.slice(0, 31), -1]),
      JSON.stringify([...bytes.slice(0, 31), 1.5]),
      JSON.stringify([...bytes.slice(0, 31), '1']),
      '{"hash":[]}',
      'not json',
    ]) {
      expect(() => parseTransactionHashBytes(body)).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })
})
