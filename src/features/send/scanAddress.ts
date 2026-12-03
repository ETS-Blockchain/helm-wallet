/**
 * Scanning is stricter than manual entry on purpose: a QR code must contain
 * exactly one raw 64-character address, with no trim, 0x prefix, URI, or
 * whitespace tolerance.
 */
export function assertScannedAddress(value: string): string {
  if (typeof value !== 'string' || !/^[0-9a-fA-F]{64}$/u.test(value)) {
    throw new Error('The QR code must contain one 64-character address.')
  }
  return value.toLowerCase()
}
