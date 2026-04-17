export interface OutputId {
  tx_hash: string
  index: number
}

export interface Input {
  output_id: OutputId
  witness: string
  public_key: string
  signature: string
}

export interface Output {
  version: number
  amount: number
  data: string
  commitment: string
}

export interface Transaction {
  inputs: Input[]
  outputs: Output[]
}

export interface OutputEntry {
  id: OutputId
  output: Output
}

export interface BroadcastResult {
  hash: string
  location?: string
}
