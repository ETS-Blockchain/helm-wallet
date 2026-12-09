import { describe, expect, it } from 'vitest'

import { HelmIncompatibleResponseError } from '../../src/lib/helm/errors'
import {
  decodeFeeEstimate,
  decodeHealthStatus,
  decodeNodeInfo,
  decodeTransactionStatus,
  parseFeeEstimate,
  parseHealthStatus,
  parseNodeErrorEnvelope,
  parseNodeInfo,
  parseTransactionHashBytes,
  parseTransactionStatus,
} from '../../src/lib/helm/schemas'

const TIP_HASH = 'ab'.repeat(32)
const BLOCK_HASH = 'cd'.repeat(32)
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

describe('HealthStatus schema', () => {
  it('decodes a healthy node and a tip-less node', () => {
    expect(
      parseHealthStatus(
        `{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":42,"tip_hash":"${TIP_HASH}"}`,
      ),
    ).toEqual({
      status: 'ok',
      syncing: false,
      needs_reindex: false,
      tip_height: 42,
      tip_hash: TIP_HASH,
    })
    expect(
      decodeHealthStatus({
        status: 'reindex_required',
        syncing: true,
        needs_reindex: true,
        tip_height: 0,
        tip_hash: null,
      }),
    ).toEqual({
      status: 'reindex_required',
      syncing: true,
      needs_reindex: true,
      tip_height: 0,
      tip_hash: null,
    })
  })

  it('decodes a quarantined 503 body as a structured value', () => {
    const health = parseHealthStatus(
      `{"status":"reindex_required","syncing":false,"needs_reindex":true,"tip_height":7,"tip_hash":"${TIP_HASH}"}`,
    )
    expect(health.needs_reindex).toBe(true)
    expect(health.status).toBe('reindex_required')
  })

  it('rejects unknown status values, wrong types, and out-of-range tips', () => {
    const valid = (overrides: string) =>
      `{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":42,"tip_hash":null${overrides}}`
    for (const json of [
      valid(',' + '"extra":1'),
      '{"status":"degraded","syncing":false,"needs_reindex":false,"tip_height":42,"tip_hash":null}',
      '{"status":"ok","syncing":1,"needs_reindex":false,"tip_height":42,"tip_hash":null}',
      '{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":-1,"tip_hash":null}',
      '{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":4294967296,"tip_hash":null}',
      '{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":42,"tip_hash":"0x00"}',
      '{"status":"ok","syncing":false,"needs_reindex":false,"tip_height":42}',
    ]) {
      expect(() => parseHealthStatus(json)).toThrow(HelmIncompatibleResponseError)
    }
  })
})

describe('TransactionStatus schema', () => {
  it('decodes every canonical status with confirmations and block detail', () => {
    for (const status of ['pending', 'confirmed', 'orphaned', 'unknown']) {
      expect(
        parseTransactionStatus(
          `{"tx_hash":"${TIP_HASH}","status":"${status}","confirmations":6,"block_hash":"${BLOCK_HASH}","height":12,"fee":18446744073709551615,"vsize":250}`,
        ),
      ).toEqual({
        tx_hash: TIP_HASH,
        status,
        confirmations: 6n,
        block_hash: BLOCK_HASH,
        height: 12,
        fee: 18446744073709551615n,
        vsize: 250n,
      })
    }
  })

  it('accepts null block detail for an unmined transaction', () => {
    expect(
      decodeTransactionStatus({
        tx_hash: TIP_HASH,
        status: 'pending',
        confirmations: 0n,
        block_hash: null,
        height: null,
        fee: null,
        vsize: null,
      }),
    ).toEqual({
      tx_hash: TIP_HASH,
      status: 'pending',
      confirmations: 0n,
      block_hash: null,
      height: null,
      fee: null,
      vsize: null,
    })
  })

  it('rejects unknown statuses, bad hashes, and mis-typed optional fields', () => {
    const valid = `{"tx_hash":"${TIP_HASH}","status":"pending","confirmations":0,"block_hash":null,"height":null,"fee":null,"vsize":null}`
    for (const json of [
      valid.replace('"status":"pending"', '"status":"dropped"'),
      valid.replace(TIP_HASH, TIP_HASH.toUpperCase()),
      valid.replace('"height":null', '"height":-1'),
      valid.replace('"height":null', '"height":4294967296'),
      valid.replace('"fee":null', '"fee":"1"'),
      valid.replace('"vsize":null', '"vsize":1.5'),
      valid.replace('"confirmations":0', '"confirmations":-1'),
      valid.replace('"block_hash":null', '"block_hash":"00"'),
      valid.replace('}', ',"extra":1}'),
      valid.slice(0, -1),
    ]) {
      expect(() => parseTransactionStatus(json)).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })
})

describe('FeeEstimate schema', () => {
  it('decodes rates, u64 sizes, and a suggested absolute fee', () => {
    expect(
      parseFeeEstimate(
        '{"mempool_size":2,"mempool_vsize":18446744073709551615,"min_fee_rate":0,"median_fee_rate":1.5,"max_fee_rate":2,"suggested_fee_rate":1.5,"suggested_fee":375}',
      ),
    ).toEqual({
      mempool_size: 2,
      mempool_vsize: 18446744073709551615n,
      min_fee_rate: 0,
      median_fee_rate: 1.5,
      max_fee_rate: 2,
      suggested_fee_rate: 1.5,
      suggested_fee: 375n,
    })
  })

  it('keeps a missing suggested fee as null', () => {
    expect(
      decodeFeeEstimate({
        mempool_size: 0,
        mempool_vsize: 0n,
        min_fee_rate: 0,
        median_fee_rate: 0,
        max_fee_rate: 0,
        suggested_fee_rate: 0,
        suggested_fee: null,
      }).suggested_fee,
    ).toBeNull()
  })

  it('rejects non-finite or negative rates and mis-typed sizes', () => {
    const base = {
      mempool_size: 0,
      mempool_vsize: 0n,
      min_fee_rate: 0,
      median_fee_rate: 0,
      max_fee_rate: 0,
      suggested_fee_rate: 0,
      suggested_fee: null,
    }
    for (const value of [
      { ...base, min_fee_rate: Number.NaN },
      { ...base, max_fee_rate: Number.POSITIVE_INFINITY },
      { ...base, suggested_fee_rate: -1 },
      { ...base, mempool_size: -1 },
      { ...base, mempool_size: 1.5 },
      { ...base, mempool_vsize: -1n },
      { ...base, suggested_fee: -1n },
      { ...base, extra: true },
    ]) {
      expect(() => decodeFeeEstimate(value)).toThrow(HelmIncompatibleResponseError)
    }
  })
})

describe('flat node error envelope', () => {
  it('decodes code, message, details, and request id', () => {
    expect(
      parseNodeErrorEnvelope(
        '{"code":"duplicate_transaction","message":"already pending","details":{"tx_hash":"ab"},"request_id":"req-1"}',
      ),
    ).toEqual({
      code: 'duplicate_transaction',
      message: 'already pending',
      details: { tx_hash: 'ab' },
      requestId: 'req-1',
    })
  })

  it('sanitizes and bounds the message', () => {
    const message = `bad\u0000node\nresponse ${'x'.repeat(900)}`
    const envelope = parseNodeErrorEnvelope(
      JSON.stringify({
        code: 'invalid_transaction',
        message,
        details: null,
        request_id: '',
      }),
    )
    expect(envelope.message).not.toContain('\u0000')
    expect(envelope.message.length).toBeLessThanOrEqual(512)
    expect(envelope.details).toBeNull()
  })

  it('accepts absent details and request id but rejects unknown or malformed fields', () => {
    expect(parseNodeErrorEnvelope('{"code":"conflict","message":"spent"}')).toEqual({
      code: 'conflict',
      message: 'spent',
      details: null,
      requestId: '',
    })
    for (const json of [
      '{"code":1,"message":"x"}',
      '{"code":"x"}',
      '{"message":"x"}',
      '{"code":"x","message":"y","extra":1}',
      '[]',
      'null',
      'not json',
    ]) {
      expect(() => parseNodeErrorEnvelope(json)).toThrow(
        HelmIncompatibleResponseError,
      )
    }
  })
})
