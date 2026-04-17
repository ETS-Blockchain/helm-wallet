import { assertHex, strip0x, toBytes } from './hex'
import type { BroadcastResult, OutputEntry, Transaction } from './types'

export function apiBaseFromEnv(): string {
  const fromEnv = (import.meta.env.VITE_HELM_API_BASE_URL as string | undefined)?.trim()
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv.replace(/\/+$/, '')
  }

  // Use Vite proxy in dev to avoid browser CORS restrictions.
  if (import.meta.env.DEV) {
    return '/helm-api'
  }

  return 'https://helm.byzantium.etsmtl.club'
}

export function formatBroadcastHash(hash: string): string {
  if (!hash) {
    return ''
  }
  try {
    return assertHex(hash, 32, 'broadcast hash')
  } catch {
    return hash
  }
}

export class HelmApi {
  private readonly base: string

  constructor(baseUrl: string) {
    this.base = baseUrl.trim().replace(/\/+$/, '')
  }

  async getInfo(): Promise<Record<string, unknown>> {
    return this.getJson<Record<string, unknown>>('/info')
  }

  async searchOutputs(addressHex: string): Promise<OutputEntry[]> {
    const address = assertHex(addressHex, 32, 'address')
    // Helm Query::Addresses expects each address as [u8; 32], not hex text.
    const raw = await this.postJson<unknown>('/outputs/search', {
      Addresses: [Array.from(toBytes(address, 32, 'address'))],
    })

    return decodeOutputEntries(raw)
  }

  async broadcastTransaction(tx: Transaction): Promise<BroadcastResult> {
    const url = `${this.base}/transactions`
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tx),
    })

    if (!response.ok) {
      const body = await response.text()
      throw new Error(`POST /transactions failed (${response.status}): ${body}`)
    }

    const location = response.headers.get('location') ?? ''
    const body = (await response.json()) as unknown
    return {
      hash: decodeTransactionHash(body),
      location,
    }
  }

  private async getJson<T>(path: string): Promise<T> {
    const response = await fetch(`${this.base}${path}`)
    if (!response.ok) {
      const body = await response.text()
      throw new Error(`GET ${path} failed (${response.status}): ${body}`)
    }
    return (await response.json()) as T
  }

  private async postJson<T>(path: string, payload: unknown): Promise<T> {
    const response = await fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const body = await response.text()
      throw new Error(`POST ${path} failed (${response.status}): ${body}`)
    }

    return (await response.json()) as T
  }
}

function decodeTransactionHash(value: unknown): string {
  if (typeof value === 'string') {
    return assertHex(strip0x(value), 32, 'transaction hash')
  }

  if (
    Array.isArray(value) &&
    value.length === 32 &&
    value.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 255)
  ) {
    return value.map((n) => n.toString(16).padStart(2, '0')).join('')
  }

  throw new Error('Unexpected transaction hash payload from /transactions')
}

function decodeOutputEntries(value: unknown): OutputEntry[] {
  if (!Array.isArray(value)) {
    throw new Error('Unexpected /outputs/search payload: expected an array')
  }

  return value.map((entry, index) => decodeOutputEntry(entry, index))
}

function decodeOutputEntry(value: unknown, index: number): OutputEntry {
  // Helm commonly returns tuple form: [OutputId, Output]
  if (Array.isArray(value) && value.length === 2) {
    return {
      id: decodeOutputId(value[0], index),
      output: decodeOutput(value[1], index),
    }
  }

  // Also accept object form: { id, output }
  if (isObject(value) && 'id' in value && 'output' in value) {
    return {
      id: decodeOutputId((value as Record<string, unknown>).id, index),
      output: decodeOutput((value as Record<string, unknown>).output, index),
    }
  }

  throw new Error(`Unexpected output entry at index ${index}`)
}

function decodeOutputId(value: unknown, index: number): OutputEntry['id'] {
  if (!isObject(value)) {
    throw new Error(`Invalid output id at index ${index}`)
  }

  const txHash = value.tx_hash
  const idx = value.index
  if (typeof txHash !== 'string' || !Number.isInteger(idx)) {
    throw new Error(`Invalid output id fields at index ${index}`)
  }

  const parsedIndex = idx as number
  if (parsedIndex < 0 || parsedIndex > 255) {
    throw new Error(`Invalid output index at index ${index}`)
  }

  return {
    tx_hash: assertHex(strip0x(txHash), 32, `output id tx_hash at ${index}`),
    index: parsedIndex,
  }
}

function decodeOutput(value: unknown, index: number): OutputEntry['output'] {
  if (!isObject(value)) {
    throw new Error(`Invalid output at index ${index}`)
  }

  const version = value.version
  const amount = value.amount
  const data = value.data
  const commitment = value.commitment

  if (!Number.isInteger(version) || !Number.isInteger(amount)) {
    throw new Error(`Invalid output numeric fields at index ${index}`)
  }

  const parsedVersion = version as number
  const parsedAmount = amount as number

  if (parsedVersion < 0 || parsedVersion > 255) {
    throw new Error(`Invalid output version at index ${index}`)
  }

  if (parsedAmount < 0) {
    throw new Error(`Invalid output amount at index ${index}`)
  }

  if (typeof data !== 'string' || typeof commitment !== 'string') {
    throw new Error(`Invalid output hex fields at index ${index}`)
  }

  return {
    version: parsedVersion,
    amount: parsedAmount,
    data: assertHex(strip0x(data), 32, `output data at ${index}`),
    commitment: assertHex(strip0x(commitment), 32, `output commitment at ${index}`),
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}