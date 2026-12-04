import {
  accountFromSecretKey,
  deriveAddressData,
  deriveAddressDataFromSeed,
  deriveAddressSeed,
  generateSecretKey,
  importAccountSecret,
} from '../helm/address'
import { toHex } from '../helm/hex'
import type {
  VaultAccountAddressRecord,
  VaultAccountSecretRecord,
} from './types'

export interface AccountRecordOptions {
  id?: string
  createdAt?: string
}

function secureIdSuffix(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    return Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  }
  throw new Error('Secure account ID generation is unavailable.')
}

function newAccountId(): string {
  return `account-${secureIdSuffix()}`
}

function newAddressId(): string {
  return `address-${secureIdSuffix()}`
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
        addressSeedHex: deriveAddressSeed(material.secretKey),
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
      addressSeedHex: deriveAddressSeed(material.secretKey),
      createdAt: options.createdAt ?? new Date().toISOString(),
    }
  } finally {
    material.secretKey.fill(0)
  }
}

/** Removes secret material from an in-memory record after it is stored. */
export function clearAccountSecret(
  account: VaultAccountSecretRecord,
): void {
  account.secretKeyHex = ''
  account.addressSeedHex = ''
}

/**
 * Adds another address derived from the same key and address seed. Only the
 * one-based `index` differs; the account secret and public key stay unchanged.
 */
export function newAccountAddressRecord(
  publicKeyHex: string,
  seedHex: string,
  index: number,
  options: AccountRecordOptions = {},
): VaultAccountAddressRecord {
  const data = deriveAddressDataFromSeed(seedHex, index)
  return {
    id: options.id ?? newAddressId(),
    data,
    address: deriveAddressData(publicKeyHex, data),
    index,
    createdAt: options.createdAt ?? new Date().toISOString(),
  }
}
