import { beforeAll, describe, expect, it } from 'vitest'

import { accountFromSecretKey } from '../../src/lib/helm/address'
import { strip0x, toHex, usizeBe } from '../../src/lib/helm/hex'
import { planPayment } from '../../src/lib/helm/payment'
import {
  computeSighash,
  computeTransactionHash,
  createOutput,
  signPayment,
  signTransaction,
} from '../../src/lib/helm/transaction'
import type {
  NodeProfile,
  Output,
  OutputEntry,
  OutputId,
  SignedTransaction,
  Transaction,
} from '../../src/lib/helm/types'
import {
  ZERO32,
  buildExactMatchFixtures,
  deterministicHash,
  deterministicSecret,
} from './fixtures'
import {
  HELM_COMMIT,
  prepareDifferential,
  runCli,
  runFixture,
  type DifferentialBuild,
  type RustFixtureResult,
} from './helm-source'
import { startRecordingStub } from './stub'

const NODE_PROFILE: NodeProfile = {
  id: 'differential-node',
  name: 'Differential Node',
  baseUrl: 'http://127.0.0.1:9',
  networkLabel: 'differential',
  dedicated: true,
}

interface CliSendReport {
  address: string
  spendableBalance: bigint
  hash: string
  amount: bigint
  recipient: string
  change: bigint
  transactionHash: string
  status: string
}

interface WireInput {
  output_id: { tx_hash: string; index: number }
  public_key: string
  witness: string
  signature: string
}

interface WireOutput {
  version: number
  amount: number
  data: string
  commitment: string
}

interface WireTransaction {
  inputs: WireInput[]
  outputs: WireOutput[]
}

const EXACT_MATCH_FIXTURES = await buildExactMatchFixtures(36)
let build: DifferentialBuild

function normalizeHex(value: string): string {
  return strip0x(value.trim()).toLowerCase()
}

/**
 * The pinned commit has no machine-readable flag, so parse the formatted
 * wallet/transaction/broadcast report printed by `send-to`.
 */
function parseCliReport(stdout: string): CliSendReport {
  const values = new Map<string, string>()

  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.replace(/^\s*│\s*/, '').trimEnd()
    const match = /^([A-Za-z][A-Za-z ]*):\s+(.+)$/.exec(line)
    if (match === null) {
      continue
    }
    if (values.has(match[1])) {
      throw new Error(`duplicate CLI report field: ${match[1]}`)
    }
    values.set(match[1], match[2])
  }

  const text = (label: string): string => {
    const value = values.get(label)
    if (value === undefined) {
      throw new Error(`CLI report is missing "${label}"\n${stdout}`)
    }
    return value
  }
  const units = (label: string): bigint => {
    const match = /^(\d+) units$/.exec(text(label))
    if (match === null) {
      throw new Error(`CLI report field "${label}" is not a unit amount`)
    }
    return BigInt(match[1])
  }

  return {
    address: text('Address'),
    spendableBalance: units('Spendable Balance'),
    hash: text('Hash'),
    amount: units('Amount'),
    recipient: text('Recipient'),
    change: units('Change'),
    transactionHash: text('Transaction Hash'),
    status: text('Status'),
  }
}

function parseWireTransaction(raw: string): Transaction {
  const wire = JSON.parse(raw) as WireTransaction

  return {
    inputs: wire.inputs.map((input) => ({
      output_id: {
        tx_hash: normalizeHex(input.output_id.tx_hash),
        index: input.output_id.index,
      },
      public_key: normalizeHex(input.public_key),
      witness: input.witness,
      signature: normalizeHex(input.signature),
    })),
    outputs: wire.outputs.map((output) => {
      if (output.version !== 1) {
        throw new Error(`unexpected output version ${output.version}`)
      }
      return {
        version: 1,
        amount: BigInt(output.amount),
        data: normalizeHex(output.data),
        commitment: normalizeHex(output.commitment),
      }
    }),
  }
}

function parseRustTransaction(result: RustFixtureResult): Transaction {
  return {
    inputs: result.transaction.inputs.map((input) => ({
      output_id: {
        tx_hash: normalizeHex(input.output_id.tx_hash),
        index: input.output_id.index,
      },
      public_key: normalizeHex(input.public_key),
      witness: input.witness,
      signature: normalizeHex(input.signature),
    })),
    outputs: result.transaction.outputs.map((output) => {
      if (output.version !== 1) {
        throw new Error(`unexpected output version ${output.version}`)
      }
      return {
        version: 1,
        amount: BigInt(output.amount),
        data: normalizeHex(output.data),
        commitment: normalizeHex(output.commitment),
      }
    }),
  }
}

function expectRustParity(
  signed: SignedTransaction,
  result: RustFixtureResult,
  outpoints: readonly OutputId[],
  outputs: readonly Output[],
): void {
  const transaction = parseRustTransaction(result)
  const sighash = toHex(computeSighash(outpoints, outputs))

  expect(result.usize_bytes).toBe(8)
  expect(normalizeHex(result.sighash)).toBe(sighash)
  expect(normalizeHex(result.hash)).toBe(signed.hash)
  expect(transaction).toEqual(signed.payload)
  expect(result.signatures.map(normalizeHex)).toEqual(
    signed.payload.inputs.map((input) => input.signature),
  )
  expect(result.public_keys.map(normalizeHex)).toEqual(
    signed.payload.inputs.map((input) => input.public_key),
  )
  for (const input of transaction.inputs) {
    expect(input.witness).toBe('')
  }
  expect(toHex(computeTransactionHash(transaction))).toBe(signed.hash)
}

function secretHex(secret: Uint8Array): string {
  return Buffer.from(secret).toString('hex')
}

beforeAll(async () => {
  build = await prepareDifferential()
}, 900_000)

describe('pinned recording helm-cli exact-match parity', () => {
  it('records the pinned source revision and fixture coverage', () => {
    expect(build.revision).toBe(HELM_COMMIT)
    expect(build.sourceMode).toMatch(/^(github-clone|env:HELM_SOURCE_DIR)$/)
    expect(EXACT_MATCH_FIXTURES.length).toBeGreaterThanOrEqual(32)
    expect(new Set(EXACT_MATCH_FIXTURES.map((fixture) => fixture.secretKeyHex)).size).toBe(
      EXACT_MATCH_FIXTURES.length,
    )
    expect(EXACT_MATCH_FIXTURES.some((fixture) => fixture.utxos.length === 1)).toBe(true)
    expect(EXACT_MATCH_FIXTURES.some((fixture) => fixture.utxos.length > 1)).toBe(true)

    for (const fixture of EXACT_MATCH_FIXTURES) {
      const prefix = fixture.utxos
        .slice(0, -1)
        .reduce((sum, entry) => sum + entry.output.amount, 0n)
      expect(prefix < fixture.amount).toBe(true)
      expect(fixture.amount < fixture.total).toBe(true)
      expect(fixture.total - fixture.amount > 0n).toBe(true)
    }

    console.log(
      `[differential] helm ${build.revision} (${build.sourceMode}) built with ${build.cargoVersion}; ${EXACT_MATCH_FIXTURES.length} exact-match fixtures`,
    )
  })

  for (const fixture of EXACT_MATCH_FIXTURES) {
    it(`${fixture.name} matches the CLI address, signed bytes, sighash, and hash`, async () => {
      const plan = planPayment({
        accountId: fixture.name,
        nodeProfile: NODE_PROFILE,
        senderAddress: fixture.sender.address,
        recipient: fixture.recipient,
        amount: fixture.amount,
        utxos: [...fixture.utxos],
      })

      expect(plan.selectedUtxos).toHaveLength(fixture.utxos.length)
      expect(plan.outputs).toHaveLength(2)
      expect(plan.outputs[0]).toEqual({
        version: 1,
        amount: fixture.amount,
        data: ZERO32,
        commitment: fixture.recipient,
      })
      expect(plan.outputs[1]).toEqual({
        version: 1,
        amount: fixture.total - fixture.amount,
        data: ZERO32,
        commitment: fixture.sender.address,
      })

      const signed = await signPayment(plan, fixture.sender.secretKey)
      const stub = await startRecordingStub(fixture.utxos)

      try {
        const cli = await runCli({
          peer: stub.url,
          secretKeyHex: fixture.secretKeyHex,
          recipient: fixture.recipient,
          amount: fixture.amount,
        })

        expect(cli.status, cli.stderr).toBe(0)
        expect(stub.outputsRequests).toHaveLength(1)
        expect(stub.transactionRequests).toHaveLength(1)
        expect(stub.outputsRequests[0].json).toEqual({
          Addresses: [fixture.sender.address],
        })

        const report = parseCliReport(cli.stdout)
        expect(normalizeHex(report.address)).toBe(fixture.sender.address)
        expect(report.spendableBalance).toBe(fixture.total)
        expect(normalizeHex(report.hash)).toBe(signed.hash)
        expect(report.amount).toBe(fixture.amount)
        expect(normalizeHex(report.recipient)).toBe(fixture.recipient)
        expect(report.change).toBe(fixture.total - fixture.amount)
        expect(report.status).toContain('Success')
        expect(normalizeHex(report.transactionHash)).toBe('00'.repeat(32))

        const captured = parseWireTransaction(stub.transactionRequests[0].body)
        expect(captured).toEqual(signed.payload)

        for (const [index, input] of captured.inputs.entries()) {
          expect(input.output_id).toEqual(fixture.utxos[index].id)
          expect(input.public_key).toBe(fixture.sender.publicKeyHex)
          expect(input.witness).toBe('')
          expect(input.signature).toBe(signed.payload.inputs[index].signature)
        }
        expect(captured.outputs).toEqual(plan.outputs)

        expect(
          toHex(
            computeSighash(
              captured.inputs.map((input) => input.output_id),
              captured.outputs,
            ),
          ),
        ).toBe(toHex(plan.sighash))
        expect(toHex(computeSighash(plan.selectedUtxos.map((entry) => entry.id), plan.outputs))).toBe(
          toHex(plan.sighash),
        )
        expect(toHex(computeTransactionHash(captured))).toBe(signed.hash)
      } finally {
        await stub.close()
      }
    })
  }
})

describe('pinned helm-core policy differentials', () => {
  it('matches the core helper when zero change is omitted instead of emitted', async () => {
    const secret = deterministicSecret('policy:zero-change')
    const account = await accountFromSecretKey(secret)
    const recipient = (
      await accountFromSecretKey(deterministicSecret('policy:zero-change:recipient'))
    ).address
    const utxo: OutputEntry = {
      id: { tx_hash: deterministicHash('policy:zero-change:utxo'), index: 9 },
      output: {
        version: 1,
        amount: 50_000n,
        data: ZERO32,
        commitment: account.address,
      },
    }

    const plan = planPayment({
      accountId: 'policy-zero-change',
      nodeProfile: NODE_PROFILE,
      senderAddress: account.address,
      recipient,
      amount: 50_000n,
      utxos: [utxo],
    })
    expect(plan.selectedUtxos).toEqual([utxo])
    expect(plan.outputs).toHaveLength(1)

    const signed = await signPayment(plan, account.secretKey)
    const rust = await runFixture({
      outpoints: [utxo.id],
      outputs: plan.outputs,
      secrets: [secretHex(secret)],
    })
    expectRustParity(signed, rust, [utxo.id], plan.outputs)

    const stub = await startRecordingStub([utxo])
    try {
      const cli = await runCli({
        peer: stub.url,
        secretKeyHex: secretHex(secret),
        recipient,
        amount: plan.amount,
      })
      expect(cli.status, cli.stderr).toBe(0)
      const report = parseCliReport(cli.stdout)
      const captured = parseWireTransaction(stub.transactionRequests[0].body)

      // The CLI always emits the self change output, even when it is zero.
      expect(captured.outputs).toHaveLength(2)
      expect(captured.outputs[1]).toEqual({
        version: 1,
        amount: 0n,
        data: ZERO32,
        commitment: account.address,
      })
      expect(captured.inputs).toHaveLength(1)
      expect(captured).not.toEqual(signed.payload)
      expect(captured.inputs[0].signature).not.toBe(signed.payload.inputs[0].signature)
      expect(normalizeHex(report.hash)).toBe(toHex(computeTransactionHash(captured)))
      expect(normalizeHex(report.hash)).not.toBe(signed.hash)
    } finally {
      await stub.close()
    }
  })

  it('matches sufficient-prefix selection while the CLI spends every UTXO', async () => {
    const secret = deterministicSecret('policy:prefix')
    const account = await accountFromSecretKey(secret)
    const recipient = (
      await accountFromSecretKey(deterministicSecret('policy:prefix:recipient'))
    ).address
    const utxos: OutputEntry[] = [1_000n, 2_000n, 3_000n].map((amount, index) => ({
      id: { tx_hash: deterministicHash(`policy:prefix:utxo:${index}`), index },
      output: {
        version: 1,
        amount,
        data: ZERO32,
        commitment: account.address,
      },
    }))

    const plan = planPayment({
      accountId: 'policy-prefix',
      nodeProfile: NODE_PROFILE,
      senderAddress: account.address,
      recipient,
      amount: 1_500n,
      utxos,
    })
    expect(plan.selectedUtxos).toEqual(utxos.slice(0, 2))
    expect(plan.outputs).toEqual([
      { version: 1, amount: 1_500n, data: ZERO32, commitment: recipient },
      { version: 1, amount: 1_500n, data: ZERO32, commitment: account.address },
    ])

    const signed = await signPayment(plan, account.secretKey)
    const rust = await runFixture({
      outpoints: plan.selectedUtxos.map((entry) => entry.id),
      outputs: plan.outputs,
      secrets: [secretHex(secret)],
    })
    expectRustParity(
      signed,
      rust,
      plan.selectedUtxos.map((entry) => entry.id),
      plan.outputs,
    )

    const stub = await startRecordingStub(utxos)
    try {
      const cli = await runCli({
        peer: stub.url,
        secretKeyHex: secretHex(secret),
        recipient,
        amount: plan.amount,
      })
      expect(cli.status, cli.stderr).toBe(0)
      const report = parseCliReport(cli.stdout)
      const captured = parseWireTransaction(stub.transactionRequests[0].body)

      expect(captured.inputs).toHaveLength(3)
      expect(captured.outputs).toHaveLength(2)
      expect(captured.outputs[1].amount).toBe(4_500n)
      expect(captured).not.toEqual(signed.payload)
      expect(normalizeHex(report.hash)).toBe(toHex(computeTransactionHash(captured)))
      expect(normalizeHex(report.hash)).not.toBe(signed.hash)
    } finally {
      await stub.close()
    }
  })

  it('matches an arbitrary explicit outpoint and output plan through the core helper', async () => {
    const secret = deterministicSecret('policy:arbitrary')
    const account = await accountFromSecretKey(secret)
    const recipient = (
      await accountFromSecretKey(deterministicSecret('policy:arbitrary:recipient'))
    ).address
    const outpoints: OutputId[] = [
      { tx_hash: deterministicHash('policy:arbitrary:outpoint:0'), index: 200 },
      { tx_hash: deterministicHash('policy:arbitrary:outpoint:1'), index: 0 },
    ]
    const outputs: Output[] = [
      createOutput(700n, recipient),
      createOutput(800n, account.address),
      createOutput(900n, deterministicHash('policy:arbitrary:third'), '5a'.repeat(32)),
    ]

    const signed = await signTransaction({
      outpoints,
      outputs,
      secretKey: account.secretKey,
    })
    const rust = await runFixture({
      outpoints,
      outputs,
      secrets: [secretHex(secret)],
    })
    expectRustParity(signed, rust, outpoints, outputs)

    expect(signed.payload.inputs).toHaveLength(2)
    expect(signed.payload.outputs).toEqual(outputs)
    expect(signed.payload.inputs[0].signature).toBe(signed.payload.inputs[1].signature)
  })

  it('uses 8-byte usize count vectors for one, two, and three inputs', async () => {
    expect(process.arch).toBe('x64')
    expect(usizeBe(1)).toHaveLength(8)
    expect(toHex(usizeBe(1))).toBe('0000000000000001')
    expect(toHex(usizeBe(256))).toBe('0000000000000100')

    for (const inputCount of [1, 2, 3]) {
      const secret = deterministicSecret(`usize:${inputCount}`)
      const account = await accountFromSecretKey(secret)
      const recipient = (
        await accountFromSecretKey(deterministicSecret(`usize:${inputCount}:recipient`))
      ).address
      const outpoints: OutputId[] = Array.from({ length: inputCount }, (_, index) => ({
        tx_hash: deterministicHash(`usize:${inputCount}:outpoint:${index}`),
        index,
      }))
      const outputs = [createOutput(BigInt(100 * inputCount), recipient)]
      const signed = await signTransaction({
        outpoints,
        outputs,
        secretKey: account.secretKey,
      })
      const rust = await runFixture({
        outpoints,
        outputs,
        secrets: [secretHex(secret)],
      })

      expect(rust.usize_bytes).toBe(8)
      expectRustParity(signed, rust, outpoints, outputs)
      expect(toHex(computeTransactionHash(signed.payload))).toBe(signed.hash)
    }
  })
})
