import { MAX_U64 } from './hex'

/**
 * The node stores balances as integer micro-helm. One helm is 1 ɛ and one
 * micro-helm is 0.000001 ɛ, so every conversion below is integer-only.
 */
export const MICRO_HELM_PER_HELM = 1_000_000n
export const MAX_DISPLAY_DECIMALS = 6

export type AmountUnit = 'helm' | 'micro'

export type AmountParseCode =
  | 'EMPTY'
  | 'INVALID'
  | 'NEGATIVE'
  | 'ZERO'
  | 'TOO_MANY_DECIMALS'
  | 'WHOLE_ONLY'
  | 'TOO_LARGE'

export type AmountParseResult =
  | { ok: true; micro: bigint; normalized: string }
  | { ok: false; code: AmountParseCode; message: string }

const DECIMAL_INPUT = /^([0-9]*)(?:\.([0-9]*))?$/u

function groupWhole(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')
}

/**
 * Formats a micro-helm integer for display. Up to six decimals are kept,
 * trailing zeros are trimmed, and at least two decimals always remain.
 */
export function formatHelm(micro: string | bigint | null | undefined): string {
  if (micro === null || micro === undefined) {
    return '—'
  }
  let value: bigint
  try {
    value = typeof micro === 'bigint' ? micro : BigInt(micro)
  } catch {
    return '—'
  }
  const negative = value < 0n
  if (negative) {
    value = -value
  }
  const whole = value / MICRO_HELM_PER_HELM
  const rawFraction = (value % MICRO_HELM_PER_HELM)
    .toString()
    .padStart(MAX_DISPLAY_DECIMALS, '0')
  const trimmed = rawFraction.replace(/0+$/u, '')
  const fraction = trimmed.length < 2 ? trimmed.padEnd(2, '0') : trimmed
  return `${negative ? '−' : ''}${groupWhole(whole.toString())}.${fraction}`
}

/** The same value without the group separator, for inputs and Max. */
export function formatHelmInput(micro: string | bigint): string {
  return formatHelm(micro).replace(/,/gu, '')
}

/**
 * Formats a micro-helm integer as a whole number. Micro-helm is the base
 * integer unit, so no decimals are shown.
 */
export function formatMicro(micro: string | bigint | null | undefined): string {
  if (micro === null || micro === undefined) {
    return '—'
  }
  let value: bigint
  try {
    value = typeof micro === 'bigint' ? micro : BigInt(micro)
  } catch {
    return '—'
  }
  const negative = value < 0n
  if (negative) {
    value = -value
  }
  return `${negative ? '−' : ''}${groupWhole(value.toString())}`
}

export function formatAmount(
  micro: string | bigint | null | undefined,
  unit: AmountUnit,
): string {
  return unit === 'micro' ? formatMicro(micro) : formatHelm(micro)
}

/** The selected unit without the group separator, for inputs and Max. */
export function formatAmountInput(
  micro: string | bigint,
  unit: AmountUnit,
): string {
  return formatAmount(micro, unit).replace(/,/gu, '')
}

export function amountUnitSymbol(unit: AmountUnit): string {
  return unit === 'micro' ? 'µɛ' : 'ɛ'
}

export function amountUnitName(unit: AmountUnit): string {
  return unit === 'micro' ? 'micro-helm' : 'helm'
}

export function parseAmount(
  raw: string,
  unit: AmountUnit,
): AmountParseResult {
  return unit === 'micro' ? parseMicroAmount(raw) : parseHelmAmount(raw)
}

export function parseMicroAmount(raw: string): AmountParseResult {
  const text = raw.trim().replace(/,/gu, '')
  if (text.length === 0) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Enter an amount.',
    }
  }
  if (text.startsWith('-')) {
    return {
      ok: false,
      code: 'NEGATIVE',
      message: 'Enter an amount greater than 0.',
    }
  }
  if (text.length > 40) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: 'That amount is too large.',
    }
  }
  if (text.includes('.')) {
    return {
      ok: false,
      code: 'WHOLE_ONLY',
      message: 'Micro-helm uses whole numbers. Switch to helm for decimals.',
    }
  }
  if (!/^[0-9]+$/u.test(text)) {
    return {
      ok: false,
      code: 'INVALID',
      message: 'Enter a whole number, like 1000000.',
    }
  }
  const micro = BigInt(text)
  if (micro <= 0n) {
    return {
      ok: false,
      code: 'ZERO',
      message: 'Enter an amount greater than 0.',
    }
  }
  if (micro > MAX_U64) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: 'That amount is larger than the wallet supports.',
    }
  }
  return { ok: true, micro, normalized: micro.toString() }
}

export function parseHelmAmount(raw: string): AmountParseResult {
  const text = raw.trim().replace(/,/gu, '')
  if (text.length === 0) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'Enter an amount.',
    }
  }
  if (text.startsWith('-')) {
    return {
      ok: false,
      code: 'NEGATIVE',
      message: 'Enter an amount greater than 0.',
    }
  }
  if (text.length > 40) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: 'That amount is too large.',
    }
  }
  const match = DECIMAL_INPUT.exec(text)
  if (match === null || (match[1] === '' && match[2] === undefined)) {
    return {
      ok: false,
      code: 'INVALID',
      message: 'Enter a number, like 1.50.',
    }
  }
  const wholeText = match[1] ?? ''
  const fractionText = match[2] ?? ''
  if (fractionText.length > MAX_DISPLAY_DECIMALS) {
    return {
      ok: false,
      code: 'TOO_MANY_DECIMALS',
      message: 'Use up to 6 decimals.',
    }
  }
  const micro =
    BigInt(wholeText === '' ? '0' : wholeText) * MICRO_HELM_PER_HELM +
    BigInt(fractionText.padEnd(MAX_DISPLAY_DECIMALS, '0') || '0')
  if (micro <= 0n) {
    return {
      ok: false,
      code: 'ZERO',
      message: 'Enter an amount greater than 0.',
    }
  }
  if (micro > MAX_U64) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: 'That amount is larger than the wallet supports.',
    }
  }
  return { ok: true, micro, normalized: formatHelmInput(micro) }
}

export function shortAddress(address: string): string {
  return address.length > 16
    ? `${address.slice(0, 6)}…${address.slice(-6)}`
    : address
}
