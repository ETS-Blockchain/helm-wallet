import { describe, expect, it } from 'vitest'

import { assertScannedAddress } from '../../src/features/send/scanAddress'

describe('scanned address validation', () => {
  it('accepts exactly one 64-character raw address and normalizes case', () => {
    expect(assertScannedAddress('AB'.repeat(32))).toBe('ab'.repeat(32))
  })

  it('accepts one 128-character data-tagged address', () => {
    expect(assertScannedAddress('AB'.repeat(64))).toBe('ab'.repeat(64))
  })

  it('rejects a QR payload with a prefix, whitespace, or the wrong length', () => {
    expect(() => assertScannedAddress(`0x${'ab'.repeat(32)}`)).toThrow(
      /64-character address/i,
    )
    expect(() => assertScannedAddress(` ${'ab'.repeat(32)}`)).toThrow(
      /64-character address/i,
    )
    expect(() => assertScannedAddress('ab'.repeat(31))).toThrow(
      /64-character address/i,
    )
    expect(() => assertScannedAddress(`helm:${'ab'.repeat(32)}`)).toThrow(
      /64-character address/i,
    )
  })
})
