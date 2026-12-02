import {
  accountFromSecretKey,
  generateSecretKey,
  importAccountSecret,
} from '../helm/address'
import { toHex } from '../helm/hex'
import type { VaultAccountSecretRecord } from './types'

export interface AccountRecordOptions {
  id?: string
  createdAt?: string
}

function newAccountId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `account-${globalThis.crypto.randomUUID()}`
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    const suffix = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    return `account-${suffix}`
  }
  throw new Error('Secure account ID generation is unavailable.')
}

function normalizeName(name: string): string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new Error('Enter an account name.')
  }
  return name.trim()
}

/** Generates a brand-new independent Ed25519 account and derives its address. */
export async function newAccountRecord(
  name: string,
  options: AccountRecordOptions = {},
): Promise<VaultAccountSecretRecord> {
  const accountName = normalizeName(name)
  const secretKey = generateSecretKey()
  try {
    const material = await accountFromSecretKey(secretKey)
    try {
      return {
        id: options.id ?? newAccountId(),
        name: accountName,
        secretKeyHex: toHex(material.secretKey),
        publicKeyHex: material.publicKeyHex,
        address: material.address,
        createdAt: options.createdAt ?? new Date().toISOString(),
      }
    } finally {
      material.secretKey.fill(0)
    }
  } finally {
    secretKey.fill(0)
  }
}

/** Imports a raw 32-byte secret and derives its public metadata locally. */
export async function importAccountRecord(
  name: string,
  secretKeyHex: string,
  options: AccountRecordOptions = {},
): Promise<VaultAccountSecretRecord> {
  const accountName = normalizeName(name)
  const material = await importAccountSecret(secretKeyHex)
  try {
    return {
      id: options.id ?? newAccountId(),
      name: accountName,
      secretKeyHex: toHex(material.secretKey),
      publicKeyHex: material.publicKeyHex,
      address: material.address,
      createdAt: options.createdAt ?? new Date().toISOString(),
    }
  } finally {
    material.secretKey.fill(0)
  }
}

/** Removes the secret field from an in-memory record after it is stored. */
export function clearAccountSecret(
  account: VaultAccountSecretRecord,
): void {
  account.secretKeyHex = ''
}
