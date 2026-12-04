export interface VaultAccountAddressRecord {
  id: string
  /** 32-byte derivation data. The standard address uses 32 zero bytes. */
  data: string
  /** BLAKE2s(publicKey || data). */
  address: string
  /** One-based derivation index when the address was generated from the seed. */
  index?: number
  createdAt: string
}

export interface VaultAccountSecretRecord {
  id: string
  name: string
  secretKeyHex: string
  publicKeyHex: string
  address: string
  /** Deterministic seed for deriving extra address data tags. */
  addressSeedHex?: string
  createdAt: string
  /**
   * Further addresses derived from the same key with non-zero data. The primary
   * `address` field above is the standard zero-data address so older backups
   * and exports stay readable.
   */
  additionalAddresses?: VaultAccountAddressRecord[]
}

export interface VaultPlaintext {
  version: 1
  accounts: VaultAccountSecretRecord[]
}

export interface VaultEnvelope {
  version: 1
  kdf: {
    name: 'PBKDF2-HMAC-SHA-256'
    iterations: number
    saltBase64: string
  }
  cipher: {
    name: 'AES-256-GCM'
    ivBase64: string
    ciphertextBase64: string
  }
}
