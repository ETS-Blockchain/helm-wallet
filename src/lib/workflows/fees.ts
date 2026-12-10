import { accountAddresses, type AccountRecord } from '../storage/db'
import { MAX_U64 } from '../helm/hex'
import { planPayment, type SenderAddress } from '../helm/payment'
import type {
  Amount,
  FeeEstimate,
  Hex32,
  NodeProfile,
  OutputEntry,
  TransactionPlan,
  UtxoPage,
} from '../helm/types'
import { readAccountBalance, WalletWorkflowError } from './wallet'
import type { UtxoSweepCache } from './sweep-cache'

/** Local V1 size estimate: witnesses are fixed-size for the supported flow. */
export const V1_INPUT_VSIZE = 81
export const V1_OUTPUT_VSIZE = 73

export type FeeSource = 'node' | 'ceiling' | 'zero'

export interface AppliedFee {
  fee: Amount
  suggestedFeeRate: number
  vsize: bigint
  source: FeeSource
  inputCount: number
  outputCount: number
  /** The final estimate used for the suggested fee and the rate tiers. */
  estimate: FeeEstimate
}

export interface FeeClient {
  getAddressUtxos(
    address: string,
    query?: { limit?: number; cursor?: string },
    options?: { signal?: AbortSignal },
  ): Promise<UtxoPage>
  getFeeEstimate(
    txVsize?: bigint,
    options?: { signal?: AbortSignal },
  ): Promise<FeeEstimate>
}

export interface ApplySuggestedFeeOptions {
  account: Pick<AccountRecord, 'id' | 'address' | 'additionalAddresses'>
  nodeProfile: NodeProfile
  recipient: Hex32
  recipientData?: Hex32
  amount: Amount
  client: FeeClient
  signal?: AbortSignal
  /** Shared sweep shared with the review step of the same draft. */
  sweepCache?: UtxoSweepCache
}

export function estimateVsize(inputCount: number, outputCount: number): bigint {
  return BigInt(inputCount * V1_INPUT_VSIZE + outputCount * V1_OUTPUT_VSIZE)
}

function ceilRate(rate: number, vsize: bigint): bigint {
  if (rate <= 0) {
    return 0n
  }
  const scaled = Math.ceil(rate * Number(vsize))
  if (!Number.isFinite(scaled) || scaled <= 0) {
    return 0n
  }
  const fee = BigInt(scaled)
  return fee > MAX_U64 ? MAX_U64 : fee
}

/** Absolute fee for a rate at an exact virtual size. */
export function feeForRate(rate: number, vsize: bigint): bigint {
  return ceilRate(rate, vsize)
}

/**
 * Uses the node's absolute `suggested_fee` when present, otherwise the ceiling
 * of the suggested rate for this exact vsize.
 */
export function suggestedFeeFor(
  estimate: { suggested_fee: Amount | null; suggested_fee_rate: number },
  vsize: bigint,
): { fee: Amount; source: FeeSource } {
  if (estimate.suggested_fee !== null) {
    return { fee: estimate.suggested_fee, source: 'node' }
  }
  const fee = ceilRate(estimate.suggested_fee_rate, vsize)
  return { fee, source: fee === 0n ? 'zero' : 'ceiling' }
}

function planAtFee(
  options: ApplySuggestedFeeOptions,
  utxos: OutputEntry[],
  senderAddresses: SenderAddress[],
  fee: Amount,
): TransactionPlan {
  return planPayment({
    accountId: options.account.id,
    nodeProfile: options.nodeProfile,
    senderAddress: options.account.address,
    senderAddresses,
    recipient: options.recipient,
    recipientData: options.recipientData,
    amount: options.amount,
    fee,
    utxos,
  })
}

/**
 * Suggests an absolute fee on fresh Spendable UTXOs. Recomputes once when the
 * fee changes the selected input count. Never writes the fee on its own.
 */
export async function applySuggestedFee(
  options: ApplySuggestedFeeOptions,
): Promise<AppliedFee> {
  const breakdown = await readAccountBalance(
    options.client,
    accountAddresses(options.account),
    options.signal,
    options.sweepCache === undefined ? {} : { sweepCache: options.sweepCache },
  )
  const senderAddresses: SenderAddress[] = accountAddresses(options.account).map(
    (address) => ({ address: address.address, data: address.data }),
  )
  if (breakdown.spendableUtxos.length === 0) {
    throw new WalletWorkflowError(
      'There are no spendable outputs to pay this fee from.',
      'INVALID_PAYMENT',
    )
  }

  let plan = planAtFee(options, breakdown.spendableUtxos, senderAddresses, 0n)
  let vsize = estimateVsize(plan.selectedUtxos.length, plan.outputs.length)
  let estimate = await options.client.getFeeEstimate(vsize)
  let { fee, source } = suggestedFeeFor(estimate, vsize)
  const firstInputCount = plan.selectedUtxos.length

  const next = planAtFee(options, breakdown.spendableUtxos, senderAddresses, fee)
  if (next.selectedUtxos.length !== firstInputCount) {
    plan = next
    vsize = estimateVsize(plan.selectedUtxos.length, plan.outputs.length)
    estimate = await options.client.getFeeEstimate(vsize)
    ;({ fee, source } = suggestedFeeFor(estimate, vsize))
  } else {
    plan = next
  }

  return {
    fee,
    suggestedFeeRate: estimate.suggested_fee_rate,
    vsize,
    source,
    inputCount: plan.selectedUtxos.length,
    outputCount: plan.outputs.length,
    estimate,
  }
}
