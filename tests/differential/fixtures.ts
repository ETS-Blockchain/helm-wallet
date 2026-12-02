import { createHash } from 'node:crypto'

import {
  accountFromSecretKey,
  type AccountKeyMaterial,
} from '../../src/lib/helm/address'
import type { OutputEntry } from '../../src/lib/helm/types'

export const ZERO32 = '00'.repeat(32)

export function blake2sHex(...parts: Uint8Array[]): string {
  const hash = createHash('blake2s256')
  for (const part of parts) {
    hash.update(part)
  }
  return hash.digest('hex')
}

export function deterministicSecret(label: string): Uint8Array {
  return new Uint8Array(createHash('blake2s256').update(label).digest())
}

export function deterministicHash(label: string): string {
  return createHash('blake2s256').update(label).digest('hex')
}

export interface ExactMatchFixture {
  readonly name: string
  readonly secretKeyHex: string
  readonly sender: AccountKeyMaterial
  readonly recipient: string
  readonly amount: bigint
  readonly total: bigint
  readonly utxos: readonly OutputEntry[]
}

/**
 * Builds deterministic single- and multi-input payments that satisfy
 *
 *   sum(first n-1) < amount < sum(all n)
 *
 * so the wallet must select every supplied UTXO and still produces non-zero
 * change. This matches the pinned CLI's "spend every returned UTXO" policy.
 */
export async function buildExactMatchFixtures(
  count = 36,
): Promise<ExactMatchFixture[]> {
  const fixtures: ExactMatchFixture[] = []

  for (let index = 0; index < count; index += 1) {
    const secret = deterministicSecret(`sender:${index}`)
    const sender = await accountFromSecretKey(secret)
    const recipientAccount = await accountFromSecretKey(
      deterministicSecret(`recipient:${index}`),
    )
    const inputCount = (index % 3) + 1
    const amounts = Array.from({ length: inputCount }, (_, inputIndex) =>
      BigInt(100_000 + index * 1_000 + inputIndex * 10_000),
    )
    const total = amounts.reduce((sum, value) => sum + value, 0n)
    const prefix = amounts
      .slice(0, -1)
      .reduce((sum, value) => sum + value, 0n)
    const amount =
      inputCount === 1
        ? total - BigInt(1 + (index % 17))
        : prefix + BigInt(1 + (index % 7))

    if (!(prefix < amount && amount < total)) {
      throw new Error(`fixture ${index} violates the exact-match inequality`)
    }

    const utxos: OutputEntry[] = amounts.map((value, inputIndex) => ({
      id: {
        tx_hash: deterministicHash(`utxo:${index}:${inputIndex}`),
        index: inputIndex,
      },
      output: {
        version: 1,
        amount: value,
        data: ZERO32,
        commitment: sender.address,
      },
    }))

    fixtures.push({
      name: `fixture-${String(index).padStart(2, '0')}-${inputCount}input`,
      secretKeyHex: Buffer.from(secret).toString('hex'),
      sender,
      recipient: recipientAccount.address,
      amount,
      total,
      utxos,
    })
  }

  return fixtures
}
