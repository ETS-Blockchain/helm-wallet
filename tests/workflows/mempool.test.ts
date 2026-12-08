import { describe, expect, it } from 'vitest'

import { ZERO_ADDRESS_DATA } from '../../src/lib/helm/address'
import { toHex } from '../../src/lib/helm/hex'
import { computeTransactionHash } from '../../src/lib/helm/transaction'
import type {
  AccountRecord,
  ActivityRecord,
} from '../../src/lib/storage/db'
import type {
  MempoolEntry,
  NodeProfile,
  Output,
  Transaction,
} from '../../src/lib/helm/types'
import {
  collectMempoolActivity,
  type MempoolNodeEntries,
} from '../../src/lib/workflows/mempool'
import { ACCOUNT, NODE_PROFILE, ZERO_32 } from './fixtures'

const NOW = Date.parse('2026-12-08T12:00:00.000Z')
const EXTERNAL = 'cc'.repeat(32)
const FOREIGN_KEY = 'ff'.repeat(32)
const LATER_PROFILE: NodeProfile = {
  ...NODE_PROFILE,
  id: 'node-2',
  name: 'Other node',
}

function output(
  amount: bigint,
  commitment: string = EXTERNAL,
  data: string = ZERO_32,
): Output {
  return { version: 1, amount, data, commitment }
}

function transaction(
  inputs: Transaction['inputs'],
  outputs: Output[],
): Transaction {
  return { inputs, outputs }
}

function input(publicKey: string): Transaction['inputs'][number] {
  return {
    output_id: { tx_hash: '11'.repeat(32), index: 0 },
    public_key: publicKey,
    witness: '',
    signature: '22'.repeat(64),
  }
}

function entry(overrides: Partial<MempoolEntry> = {}): MempoolEntry {
  return {
    transaction: transaction([], [output(10n, ACCOUNT.address)]),
    fee: 0n,
    ...overrides,
  }
}

function nodesOf(
  entries: MempoolEntry[],
  profile: NodeProfile = NODE_PROFILE,
): MempoolNodeEntries[] {
  return [{ profile, entries }]
}

function localRecord(overrides: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id: 'activity-1',
    planFingerprint: 'dd'.repeat(32),
    transactionHash: 'ee'.repeat(32),
    accountId: ACCOUNT.id,
    nodeProfileId: NODE_PROFILE.id,
    recipient: EXTERNAL,
    amount: '10',
    fee: '0',
    status: 'submitted',
    confirmations: '0',
    createdAt: '2026-12-08T11:00:00.000Z',
    updatedAt: '2026-12-08T11:00:00.000Z',
    ...overrides,
  }
}

describe('collectMempoolActivity', () => {
  it('lists a pending incoming payment to one of the account addresses', () => {
    const pending = entry({ fee: 3n })
    const [item] = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [ACCOUNT],
      records: [],
      now: NOW,
    })

    expect(item).toMatchObject({
      kind: 'mempool',
      accountId: ACCOUNT.id,
      accountName: ACCOUNT.name,
      direction: 'received',
      transactionHash: toHex(computeTransactionHash(pending.transaction)),
      nodeProfileId: NODE_PROFILE.id,
      amount: '10',
      fee: '3',
      address: ACCOUNT.address,
      at: new Date(NOW).toISOString(),
    })
    expect(item?.id).toBe(
      `mempool|${NODE_PROFILE.id}|${item?.transactionHash}|${ACCOUNT.id}|received`,
    )
  })

  it('lists a pending outgoing payment from the account key without counting change as income', () => {
    const pending = entry({
      transaction: transaction(
        [input(ACCOUNT.publicKeyHex)],
        [output(40n, EXTERNAL), output(55n, ACCOUNT.address)],
      ),
      fee: 5n,
    })
    const [item] = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [ACCOUNT],
      records: [],
      now: NOW,
    })

    expect(item).toMatchObject({
      direction: 'sent',
      amount: '40',
      fee: '5',
      address: EXTERNAL,
      transactionHash: toHex(computeTransactionHash(pending.transaction)),
    })
    expect(item?.recipientData).toBeUndefined()
  })

  it('carries the data tag for a pending payment to a data-tagged address', () => {
    const data = 'ab'.repeat(32)
    const pending = entry({
      transaction: transaction(
        [input(ACCOUNT.publicKeyHex)],
        [output(25n, EXTERNAL, data)],
      ),
    })
    const [item] = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [ACCOUNT],
      records: [],
      now: NOW,
    })

    expect(item).toMatchObject({
      direction: 'sent',
      address: EXTERNAL,
      recipientData: data,
    })
  })

  it('does not duplicate a payment that already has a local sent record', () => {
    const pending = entry({
      transaction: transaction(
        [input(ACCOUNT.publicKeyHex)],
        [output(40n, EXTERNAL)],
      ),
    })
    const hash = toHex(computeTransactionHash(pending.transaction))
    const items = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [ACCOUNT],
      records: [localRecord({ transactionHash: hash })],
      now: NOW,
    })

    expect(items).toEqual([])
  })

  it('ignores transactions that do not involve an account', () => {
    const pending = entry({
      transaction: transaction(
        [input(FOREIGN_KEY)],
        [output(40n, '99'.repeat(32))],
      ),
    })

    expect(
      collectMempoolActivity({
        nodes: nodesOf([pending]),
        accounts: [ACCOUNT],
        records: [],
        now: NOW,
      }),
    ).toEqual([])
  })

  it('ignores a pure self-transfer that has no local record', () => {
    const pending = entry({
      transaction: transaction(
        [input(ACCOUNT.publicKeyHex)],
        [output(40n, ACCOUNT.address)],
      ),
    })

    expect(
      collectMempoolActivity({
        nodes: nodesOf([pending]),
        accounts: [ACCOUNT],
        records: [],
        now: NOW,
      }),
    ).toEqual([])
  })

  it('matches derived account addresses by both commitment and data', () => {
    const derivedData = 'ab'.repeat(32)
    const derivedAddress = 'cd'.repeat(32)
    const account: AccountRecord = {
      ...ACCOUNT,
      additionalAddresses: [
        {
          id: 'address-2',
          data: derivedData,
          address: derivedAddress,
          index: 2,
          createdAt: '2026-12-08T00:00:00.000Z',
        },
      ],
    }
    const pending = entry({
      transaction: transaction([], [output(12n, derivedAddress, derivedData)]),
    })
    const [item] = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [account],
      records: [],
      now: NOW,
    })

    expect(item).toMatchObject({
      direction: 'received',
      amount: '12',
      address: derivedAddress,
    })
  })

  it('keeps entries from different profiles separate and ordered', () => {
    const first = entry({ transaction: transaction([], [output(1n, ACCOUNT.address)]) })
    const second = entry({ transaction: transaction([], [output(2n, ACCOUNT.address)]) })
    const items = collectMempoolActivity({
      nodes: [
        ...nodesOf([first], NODE_PROFILE),
        ...nodesOf([second], LATER_PROFILE),
      ],
      accounts: [ACCOUNT],
      records: [],
      now: NOW,
    })

    expect(items).toHaveLength(2)
    expect(items.map((item) => item.nodeProfileId).sort()).toEqual([
      NODE_PROFILE.id,
      LATER_PROFILE.id,
    ])
  })

  it('treats the standard zero data tag as owned output data', () => {
    const pending = entry({
      transaction: transaction(
        [],
        [output(7n, ACCOUNT.address, ZERO_ADDRESS_DATA)],
      ),
    })
    const [item] = collectMempoolActivity({
      nodes: nodesOf([pending]),
      accounts: [ACCOUNT],
      records: [],
      now: NOW,
    })

    expect(item).toMatchObject({ direction: 'received', amount: '7' })
  })
})
