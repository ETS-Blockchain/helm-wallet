import { describe, expect, it } from 'vitest'

import {
  HelmJsonError,
  MAX_U64,
  decodeMempoolEntry,
  decodeOutputEntry,
  decodeTransaction,
  parseJson,
  parseMempoolEntries,
  parseOutputEntries,
  parseOutputEntry,
  parseTransaction,
  parseU64,
  stringifyJson,
  stringifyOutputEntry,
  stringifyTransaction,
} from '../../src/lib/helm/json'
import type { OutputEntry, Transaction } from '../../src/lib/helm/types'

const TX_HASH = '01ab'.repeat(16)
const DATA = '00'.repeat(32)
const COMMITMENT = '23cd'.repeat(16)
const PUBLIC_KEY = '45ef'.repeat(16)
const SIGNATURE = 'ab'.repeat(64)

function outputEntry(amount: bigint): OutputEntry {
  return {
    id: { tx_hash: TX_HASH, index: 7 },
    output: {
      version: 1,
      amount,
      data: DATA,
      commitment: COMMITMENT,
    },
  }
}

function transaction(amount: bigint): Transaction {
  return {
    inputs: [
      {
        output_id: { tx_hash: TX_HASH, index: 7 },
        public_key: PUBLIC_KEY,
        witness: '',
        signature: SIGNATURE,
      },
    ],
    outputs: [
      {
        version: 1,
        amount,
        data: DATA,
        commitment: COMMITMENT,
      },
    ],
  }
}

function entryJson(amountToken: string): string {
  return `{"id":{"tx_hash":"${TX_HASH}","index":7},"output":{"version":1,"amount":${amountToken},"data":"${DATA}","commitment":"${COMMITMENT}"}}`
}

function transactionJson(amountToken: string): string {
  return `{"inputs":[{"output_id":{"tx_hash":"${TX_HASH}","index":7},"public_key":"${PUBLIC_KEY}","witness":"","signature":"${SIGNATURE}"}],"outputs":[{"version":1,"amount":${amountToken},"data":"${DATA}","commitment":"${COMMITMENT}"}]}`
}

describe('lossless JSON numbers', () => {
  it.each([
    ['zero', 0n],
    ['2^53 + 1', 9007199254740993n],
    ['maximum u64', MAX_U64],
  ])('preserves %s as a bigint and an unquoted JSON integer token', (_label, amount) => {
    const entry = outputEntry(amount)
    const json = stringifyOutputEntry(entry)

    expect(json).toBe(entryJson(amount.toString()))
    expect(json).toContain(`"amount":${amount.toString()}`)
    expect(json).not.toContain(`"amount":"${amount.toString()}"`)
    expect(parseOutputEntry(json)).toEqual(entry)
  })

  it('parses u64 tokens without passing through a JavaScript number', () => {
    expect(parseU64(parseJson('0'), 'amount')).toBe(0n)
    expect(parseU64(parseJson('9007199254740993'), 'amount')).toBe(9007199254740993n)
    expect(parseU64(parseJson('18446744073709551615'), 'amount')).toBe(MAX_U64)
    expect(parseU64(1n, 'amount')).toBe(1n)
    expect(() => parseU64(-1n, 'amount')).toThrow(HelmJsonError)
    expect(() => parseU64(MAX_U64 + 1n, 'amount')).toThrow(HelmJsonError)
  })

  it.each(['-1', '1.5', '1.0', '1e3', '1E3', '18446744073709551616'])(
    'rejects invalid u64 token %s',
    (token) => {
      expect(() => parseOutputEntry(entryJson(token))).toThrow(HelmJsonError)
      expect(() => parseTransaction(transactionJson(token))).toThrow(HelmJsonError)
    },
  )

  it('rejects string, null, array, and object amounts', () => {
    for (const token of ['"1"', 'null', '[]', '{}', 'true']) {
      expect(() => parseOutputEntry(entryJson(token))).toThrow(HelmJsonError)
    }
  })

  it('serializes bigint values through lossless-json', () => {
    expect(stringifyJson({ zero: 0n, aboveSafeInteger: 9007199254740993n, max: MAX_U64 })).toBe(
      '{"zero":0,"aboveSafeInteger":9007199254740993,"max":18446744073709551615}',
    )
  })

  it('rejects malformed JSON and non-string input with a codec error', () => {
    for (const json of ['', '{', '{"amount":1,}', '[1,]', '{"amount":01}']) {
      expect(() => parseJson(json)).toThrow(HelmJsonError)
    }
    expect(() => parseJson(null as unknown as string)).toThrow(HelmJsonError)
  })
})

describe('mempool entry codec', () => {
  it('decodes a pending transaction together with its fee', () => {
    const json = `[{"transaction":${transactionJson('1')},"fee":18446744073709551615}]`

    expect(parseMempoolEntries(json)).toEqual([
      { transaction: transaction(1n), fee: MAX_U64 },
    ])
    expect(
      decodeMempoolEntry(parseJson(json.slice(1, -1))),
    ).toEqual({ transaction: transaction(1n), fee: MAX_U64 })
  })

  it('accepts an empty mempool', () => {
    expect(parseMempoolEntries('[]')).toEqual([])
  })

  it('rejects malformed entries and non-array responses', () => {
    const entry = `{"transaction":${transactionJson('1')},"fee":1}`
    for (const json of [
      '{}',
      'null',
      `${entry} extra`,
      `{"transaction":${transactionJson('1')}}`,
      `{"transaction":${transactionJson('1')},"fee":"1"}`,
      `{"transaction":${transactionJson('1')},"fee":-1}`,
      `{"transaction":${transactionJson('1')},"fee":1,"extra":true}`,
      `{"transaction":{"inputs":[]},"fee":1}`,
    ]) {
      expect(() => parseMempoolEntries(`[${json}]`)).toThrow(HelmJsonError)
    }
    expect(() => parseMempoolEntries(entry)).toThrow(HelmJsonError)
  })
})

describe('OutputEntry wire codec', () => {
  it('round-trips the exact object form and arrays of entries', () => {
    const entries = [outputEntry(0n), outputEntry(MAX_U64)]
    const json = `[${stringifyOutputEntry(entries[0])},${stringifyOutputEntry(entries[1])}]`

    expect(parseOutputEntries(json)).toEqual(entries)
    expect(parseOutputEntry(stringifyOutputEntry(entries[0]))).toEqual(entries[0])
  })

  it('rejects tuple entries and wrong top-level containers', () => {
    const entry = outputEntry(1n)
    const id = `{"tx_hash":"${TX_HASH}","index":7}`
    const output = `{"version":1,"amount":1,"data":"${DATA}","commitment":"${COMMITMENT}"}`

    expect(() => parseOutputEntry(`[${id},${output}]`)).toThrow(HelmJsonError)
    expect(() => parseOutputEntries('{}')).toThrow(HelmJsonError)
    expect(() => decodeOutputEntry(null)).toThrow(HelmJsonError)
    expect(() => decodeOutputEntry({ id: entry.id })).toThrow(HelmJsonError)
    expect(() => decodeOutputEntry({ ...entry, extra: true })).toThrow(HelmJsonError)
  })

  it('requires canonical 32-byte wire hashes, data, and commitments', () => {
    expect(() => parseOutputEntry(entryJson('1').replace(TX_HASH, TX_HASH.toUpperCase()))).toThrow(
      HelmJsonError,
    )
    expect(() => parseOutputEntry(entryJson('1').replace(DATA, `0x${DATA}`))).toThrow(HelmJsonError)
    expect(() => parseOutputEntry(entryJson('1').replace(COMMITMENT, COMMITMENT.slice(2)))).toThrow(
      HelmJsonError,
    )
  })

  it('requires a V1 output and an unsigned one-byte output index', () => {
    for (const token of ['0', '2', '-1', '1.0', '1e0', '"1"']) {
      expect(() => parseOutputEntry(entryJson('1').replace('"version":1', `"version":${token}`))).toThrow(
        HelmJsonError,
      )
    }

    for (const token of ['-1', '256', '1.5', '1e0', '"7"']) {
      expect(() => parseOutputEntry(entryJson('1').replace('"index":7', `"index":${token}`))).toThrow(
        HelmJsonError,
      )
    }

    const maximumIndex = outputEntry(1n)
    maximumIndex.id.index = 255
    expect(parseOutputEntry(stringifyOutputEntry(maximumIndex))).toEqual(maximumIndex)
  })

  it('validates domain amounts and exact hex lengths before serializing', () => {
    expect(() => stringifyOutputEntry(outputEntry(-1n))).toThrow(HelmJsonError)
    expect(() => stringifyOutputEntry(outputEntry(MAX_U64 + 1n))).toThrow(HelmJsonError)

    const invalid = outputEntry(1n)
    invalid.id.index = 256
    expect(() => stringifyOutputEntry(invalid)).toThrow(HelmJsonError)
  })
})

describe('Transaction wire codec', () => {
  it('round-trips inputs, outputs, public keys, witnesses, and signatures', () => {
    const value = transaction(MAX_U64)
    value.inputs[0].witness = '00ff'
    value.outputs.push({ ...value.outputs[0], amount: 9007199254740993n })

    const json = stringifyTransaction(value)

    expect(json).toBe(
      transactionJson(MAX_U64.toString())
        .replace('"witness":""', '"witness":"00ff"')
        .replace(']}', `,{"version":1,"amount":9007199254740993,"data":"${DATA}","commitment":"${COMMITMENT}"}]}`),
    )
    expect(parseTransaction(json)).toEqual(value)
    expect(decodeTransaction(parseJson(json))).toEqual(value)
  })

  it('rejects wrong transaction arrays and missing or additional fields', () => {
    const value = transaction(1n)

    expect(() => decodeTransaction({ outputs: value.outputs })).toThrow(HelmJsonError)
    expect(() => decodeTransaction({ ...value, inputs: {} })).toThrow(HelmJsonError)
    expect(() => decodeTransaction({ ...value, outputs: {} })).toThrow(HelmJsonError)
    expect(() => decodeTransaction({ ...value, extra: null })).toThrow(HelmJsonError)
    expect(() => decodeTransaction({ ...value, inputs: [null] })).toThrow(HelmJsonError)
  })

  it('rejects malformed public keys, witnesses, and signatures', () => {
    const valid = transactionJson('1')
    const mutations = [
      valid.replace(PUBLIC_KEY, PUBLIC_KEY.slice(2)),
      valid.replace(PUBLIC_KEY, PUBLIC_KEY.toUpperCase()),
      valid.replace('"witness":""', '"witness":"0"'),
      valid.replace('"witness":""', '"witness":"0x00"'),
      valid.replace(SIGNATURE, SIGNATURE.slice(2)),
      valid.replace(SIGNATURE, SIGNATURE.toUpperCase()),
    ]

    for (const json of mutations) {
      expect(() => parseTransaction(json)).toThrow(HelmJsonError)
    }
  })

  it('rejects invalid domain values instead of emitting lossy or malformed JSON', () => {
    const negative = transaction(-1n)
    const overflow = transaction(MAX_U64 + 1n)
    const wrongAmountType = transaction(1n) as unknown as { outputs: Array<{ amount: unknown }> }
    wrongAmountType.outputs[0].amount = 1
    const nullInput = { ...transaction(1n), inputs: [null] } as unknown as Transaction
    const nullOutput = { ...transaction(1n), outputs: [null] } as unknown as Transaction

    expect(() => stringifyTransaction(negative)).toThrow(HelmJsonError)
    expect(() => stringifyTransaction(overflow)).toThrow(HelmJsonError)
    expect(() => stringifyTransaction(wrongAmountType as unknown as Transaction)).toThrow(HelmJsonError)
    expect(() => stringifyTransaction(nullInput)).toThrow(HelmJsonError)
    expect(() => stringifyTransaction(nullOutput)).toThrow(HelmJsonError)
    expect(() =>
      stringifyOutputEntry({ ...outputEntry(1n), extra: true } as unknown as OutputEntry),
    ).toThrow(HelmJsonError)
    expect(() =>
      stringifyTransaction({ ...transaction(1n), extra: true } as unknown as Transaction),
    ).toThrow(HelmJsonError)
    expect(() =>
      stringifyTransaction({
        ...transaction(1n),
        outputs: [{ ...transaction(1n).outputs[0], extra: true }],
      } as unknown as Transaction),
    ).toThrow(HelmJsonError)
  })
})
