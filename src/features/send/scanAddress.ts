/**
 * Scanning is stricter than manual entry on purpose: a QR code must contain
 * exactly one raw address, with no trim, 0x prefix, URI, or whitespace
 * tolerance. A data-tagged address is 128 hexadecimal characters: 32 bytes of
 * data followed by the 32-byte commitment.
 */
export function assertScannedAddress(value: string): string {
  if (
    typeof value !== 'string' ||
    !/^(?:[0-9a-fA-F]{64}|[0-9a-fA-F]{128})$/u.test(value)
  ) {
    throw new Error(
      'The QR code must contain one 64-character address or one 128-character data-tagged address.',
    )
  }
  return value.toLowerCase()
}
