export type Hex32 = string
export type Amount = bigint

export interface NodeProfile {
  id: string
  name: string
  baseUrl: string
  networkLabel: string
  dedicated: boolean
}

export interface OutputId {
  tx_hash: Hex32
  index: number
}

export interface Output {
  version: 1
  amount: Amount
  data: Hex32
  commitment: Hex32
}

export interface OutputEntry {
  id: OutputId
  output: Output
}

export interface Input {
  output_id: OutputId
  public_key: Hex32
  witness: string
  signature: string
}

export interface Transaction {
  inputs: Input[]
  outputs: Output[]
}

/** A transaction waiting in the node mempool and the fee it pays. */
export interface MempoolEntry {
  transaction: Transaction
  fee: Amount
}

export interface TransactionPlan {
  accountId: string
  nodeProfile: NodeProfile
  recipient: Hex32
  /** Output data for a data-tagged recipient. */
  recipientData?: Hex32
  amount: Amount
  fee: Amount
  selectedUtxos: OutputEntry[]
  outputs: Output[]
  sighash: Uint8Array
  fingerprint: Hex32
}

export interface SignedTransaction {
  hash: Hex32
  payload: Transaction
}
