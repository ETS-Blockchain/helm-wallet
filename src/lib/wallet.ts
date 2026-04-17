import { blake2s } from '@noble/hashes/blake2.js'
import { sha512 } from '@noble/hashes/sha2.js'
import { concatBytes } from '@noble/hashes/utils.js'
import * as ed from '@noble/ed25519'
import { assertHex, toBytes, toHex, u64be, usizeBe } from './hex'
import type { Input, Output, OutputEntry, OutputId, Transaction } from './types'

const ZERO32 = new Uint8Array(32)

// noble-ed25519 requires explicit SHA-512 configuration for deterministic
// signing/verification compatibility in browser environments.
ed.hashes.sha512 = sha512
ed.hashes.sha512Async = (message) => Promise.resolve(sha512(message))

export interface WalletContext {
  secretKeyBytes: Uint8Array
  publicKeyBytes: Uint8Array
  publicKeyHex: string
  selfAddressHex: string
}

export interface SendToDraft {
  tx: Transaction
  txHash: string
  selfAddress: string
  recipientAddress: string
  balance: bigint
  change: bigint
  usedInputs: number
}

interface BuildSendToArgs {
  secretKeyHex: string
  recipientAddressHex?: string
  amount: bigint
  utxos: OutputEntry[]
}

export function parseAmount(raw: string): bigint {
  if (!/^\d+$/.test(raw.trim())) {
    throw new Error('amount must be an unsigned integer')
  }
  const amount = BigInt(raw)
  if (amount === 0n) {
    throw new Error('amount must be greater than zero')
  }
  return amount
}

export async function deriveWalletFromSecret(secretKeyHex: string): Promise<WalletContext> {
  const secretKeyBytes = toBytes(secretKeyHex, 32, 'secret key')
  const publicKeyBytes = await ed.getPublicKeyAsync(secretKeyBytes)
  const selfAddress = commitment(publicKeyBytes, [ZERO32])

  return {
    secretKeyBytes,
    publicKeyBytes,
    publicKeyHex: toHex(publicKeyBytes),
    selfAddressHex: toHex(selfAddress),
  }
}

export async function buildSendToDraft(args: BuildSendToArgs): Promise<SendToDraft> {
  const wallet = await deriveWalletFromSecret(args.secretKeyHex)
  const recipient = args.recipientAddressHex?.trim()
    ? assertHex(args.recipientAddressHex, 32, 'recipient address')
    : wallet.selfAddressHex

  const selectedUtxos = args.utxos.slice(0, 255)
  const balance = selectedUtxos.reduce((sum, entry) => sum + BigInt(entry.output.amount), 0n)

  if (args.amount > balance) {
    throw new Error(`insufficient balance: have ${balance.toString()} and need ${args.amount.toString()}`)
  }

  const dataHex = toHex(ZERO32)
  const toRemote: Output = {
    version: 1,
    amount: bigintToAmountNumber(args.amount),
    data: dataHex,
    commitment: recipient,
  }

  const change = balance - args.amount
  const toSelf: Output = {
    version: 1,
    amount: bigintToAmountNumber(change),
    data: dataHex,
    commitment: wallet.selfAddressHex,
  }

  const outputs = [toRemote, toSelf]
  const outputIds = selectedUtxos.map((entry) => entry.id)
  const digest = sighash(outputIds, outputs)

  const inputs: Input[] = []
  for (const entry of selectedUtxos) {
    const signature = await ed.signAsync(digest, wallet.secretKeyBytes)
    inputs.push({
      output_id: entry.id,
      public_key: wallet.publicKeyHex,
      witness: '',
      signature: toHex(signature),
    })
  }

  const tx: Transaction = { inputs, outputs }
  const txHash = toHex(transactionHash(tx))

  return {
    tx,
    txHash,
    selfAddress: wallet.selfAddressHex,
    recipientAddress: recipient,
    balance,
    change,
    usedInputs: selectedUtxos.length,
  }
}

function commitment(publicKey: Uint8Array, chunks: Uint8Array[]): Uint8Array {
  const parts = [publicKey, ...chunks]
  return blake2s(concatBytes(...parts), { dkLen: 32 })
}

function sighash(inputs: OutputId[], outputs: Output[]): Uint8Array {
  // helm-core::sighash does not include input/output length prefixes.
  const parts: Uint8Array[] = []

  for (const input of inputs) {
    parts.push(toBytes(input.tx_hash, 32, 'output id tx hash'))
    parts.push(new Uint8Array([asByte(input.index, 'output id index')]))
  }

  for (const output of outputs) {
    parts.push(new Uint8Array([asByte(output.version, 'output version')]))
    parts.push(u64be(BigInt(output.amount)))
    parts.push(toBytes(output.data, 32, 'output data'))
    parts.push(toBytes(output.commitment, 32, 'output commitment'))
  }

  return blake2s(concatBytes(...parts), { dkLen: 32 })
}

function transactionHash(tx: Transaction): Uint8Array {
  const parts: Uint8Array[] = [usizeBe(tx.inputs.length)]
  for (const input of tx.inputs) {
    parts.push(toBytes(input.output_id.tx_hash, 32, 'input tx hash'))
    parts.push(new Uint8Array([asByte(input.output_id.index, 'input index')]))
    parts.push(toBytes(input.witness))
    parts.push(toBytes(input.public_key, 32, 'input public key'))
  }

  parts.push(usizeBe(tx.outputs.length))
  for (const output of tx.outputs) {
    parts.push(new Uint8Array([asByte(output.version, 'output version')]))
    parts.push(u64be(BigInt(output.amount)))
    parts.push(toBytes(output.data, 32, 'output data'))
    parts.push(toBytes(output.commitment, 32, 'output commitment'))
  }

  return blake2s(concatBytes(...parts), { dkLen: 32 })
}

function asByte(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error(`${label} must be a byte`)
  }
  return value
}

function bigintToAmountNumber(value: bigint): number {
  if (value < 0n || value > 18446744073709551615n) {
    throw new Error('amount must fit in u64')
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('amount exceeds browser safe integer range')
  }
  return Number(value)
}