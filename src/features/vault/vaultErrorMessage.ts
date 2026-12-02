import { AddressError } from '../../lib/helm/address'
import { VaultError } from '../../lib/vault/crypto'
import { VaultServiceError } from '../../lib/vault/service'

/** Maps vault/address failures to bounded UI text without ciphertext or keys. */
export function vaultErrorMessage(error: unknown): string {
  if (error instanceof VaultServiceError) {
    switch (error.code) {
      case 'NO_VAULT':
        return 'No wallet exists in this browser.'
      case 'VAULT_EXISTS':
        return 'A wallet already exists. Delete or reset it before restoring another.'
      case 'VAULT_LOCKED':
        return 'Unlock the wallet first.'
      case 'CONFIRMATION_MISMATCH':
        return error.message
      case 'ACCOUNT_NOT_FOUND':
        return 'That account no longer exists.'
      case 'ACCOUNT_EXISTS':
        return 'An account with that ID already exists.'
      case 'ACCOUNT_MISMATCH':
        return 'The account metadata does not match its secret key.'
      case 'INVALID_ACCOUNT':
        return 'The account record is invalid.'
      case 'INVALID_NAME':
        return 'Enter an account name.'
      case 'STORAGE_CONFLICT':
        return 'The wallet changed in another tab. Unlock again and retry.'
      case 'SIGNER_USED':
        return 'This signing request was already used. Review the payment again.'
      case 'SIGNER_LOCKED':
        return 'The wallet locked before signing. Unlock it and review the payment again.'
    }
  }

  if (error instanceof VaultError) {
    switch (error.code) {
      case 'DECRYPT_FAILED':
        return 'The password is incorrect or the vault could not be decrypted.'
      case 'PASSWORD_TOO_SHORT':
        return error.message
      case 'TOO_LARGE':
        return 'The backup is larger than the supported vault size.'
      case 'CRYPTO_UNAVAILABLE':
        return 'This browser does not provide the cryptography needed for the vault.'
      case 'INVALID_ENVELOPE':
        return 'The backup file is not a valid Helm wallet envelope.'
      case 'INVALID_PLAINTEXT':
        return 'The backup does not contain a valid wallet.'
    }
  }

  if (error instanceof AddressError) {
    return 'The secret key or derived address is invalid.'
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message
  }
  return 'The wallet operation could not be completed.'
}
