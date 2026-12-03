import { describe, expect, it } from 'vitest'

import {
  formatAmount,
  formatAmountInput,
  formatHelm,
  formatHelmInput,
  formatMicro,
  parseAmount,
  parseHelmAmount,
  parseMicroAmount,
} from '../../src/lib/helm/units'

describe('micro-helm display', () => {
  it('formats the node integer as ɛ with up to six decimals', () => {
    expect(formatHelm('1235789')).toBe('1.235789')
    expect(formatHelm('1500000')).toBe('1.50')
    expect(formatHelm('1000000')).toBe('1.00')
    expect(formatHelm('10')).toBe('0.00001')
    expect(formatHelm('0')).toBe('0.00')
  })

  it('trims trailing zeros but always keeps two decimals', () => {
    expect(formatHelm('1250000')).toBe('1.25')
    expect(formatHelm('10')).toBe('0.00001')
  })

  it('groups the whole part for reading and strips it for inputs', () => {
    expect(formatHelm('1234567890123')).toBe('1,234,567.890123')
    expect(formatHelmInput('1234567890123')).toBe('1234567.890123')
  })

  it('does not invent a balance for null or malformed input', () => {
    expect(formatHelm(null)).toBe('—')
    expect(formatHelm('not-a-number')).toBe('—')
  })
})

describe('micro-helm base unit', () => {
  it('shows the raw integer with grouping and no decimals', () => {
    expect(formatMicro('1235789')).toBe('1,235,789')
    expect(formatMicro('1000000')).toBe('1,000,000')
    expect(formatMicro('10')).toBe('10')
    expect(formatMicro('0')).toBe('0')
    expect(formatMicro(null)).toBe('—')
  })

  it('uses the selected unit for display and Max values', () => {
    expect(formatAmount('1500000', 'helm')).toBe('1.50')
    expect(formatAmount('1500000', 'micro')).toBe('1,500,000')
    expect(formatAmountInput('1500000', 'helm')).toBe('1.50')
    expect(formatAmountInput('1500000', 'micro')).toBe('1500000')
  })

  it('accepts whole micro-helm and rejects decimals with a specific fix', () => {
    expect(parseAmount('1500000', 'micro')).toEqual({
      ok: true,
      micro: 1500000n,
      normalized: '1500000',
    })
    expect(parseAmount('1,500,000', 'micro')).toMatchObject({
      ok: true,
      micro: 1500000n,
    })
    expect(parseMicroAmount('1.5')).toMatchObject({
      ok: false,
      code: 'WHOLE_ONLY',
      message: 'Micro-helm uses whole numbers. Switch to helm for decimals.',
    })
    expect(parseMicroAmount('0')).toMatchObject({ ok: false, code: 'ZERO' })
    expect(parseMicroAmount('abc')).toMatchObject({
      ok: false,
      code: 'INVALID',
    })
  })
})

describe('amount input parsing', () => {
  it('accepts up to six decimals using integer math', () => {
    expect(parseHelmAmount('1.235789')).toEqual({
      ok: true,
      micro: 1235789n,
      normalized: '1.235789',
    })
    expect(parseHelmAmount('.5')).toMatchObject({
      ok: true,
      micro: 500000n,
      normalized: '0.50',
    })
    expect(parseHelmAmount('1,234.5')).toMatchObject({
      ok: true,
      micro: 1234500000n,
    })
  })

  it('rejects a seventh decimal with the specific fix', () => {
    const result = parseHelmAmount('0.0000001')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe('TOO_MANY_DECIMALS')
      expect(result.message).toBe('Use up to 6 decimals.')
    }
  })

  it('rejects negative, zero, empty, and malformed amounts', () => {
    expect(parseHelmAmount('-1')).toMatchObject({ ok: false, code: 'NEGATIVE' })
    expect(parseHelmAmount('0')).toMatchObject({ ok: false, code: 'ZERO' })
    expect(parseHelmAmount('0.00')).toMatchObject({ ok: false, code: 'ZERO' })
    expect(parseHelmAmount('')).toMatchObject({ ok: false, code: 'EMPTY' })
    expect(parseHelmAmount('abc')).toMatchObject({ ok: false, code: 'INVALID' })
  })

  it('keeps the maximum inside the unsigned 64-bit range', () => {
    expect(parseHelmAmount('18446744073709.551615')).toMatchObject({
      ok: true,
      micro: 18446744073709551615n,
    })
    expect(parseHelmAmount('18446744073709.551616')).toMatchObject({
      ok: false,
      code: 'TOO_LARGE',
    })
  })
})
