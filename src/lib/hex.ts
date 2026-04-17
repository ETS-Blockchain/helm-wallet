const HEX_REGEX = /^[0-9a-fA-F]+$/

export function strip0x(value: string): string {
  return value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value
}

export function assertHex(value: string, sizeBytes?: number, label = 'value'): string {
  const normalized = strip0x(value.trim())

  if (normalized.length === 0) {
    throw new Error(`${label} must not be empty`)
  }

  if (!HEX_REGEX.test(normalized)) {
    throw new Error(`${label} must be valid hex`) 
  }

  if (sizeBytes !== undefined && normalized.length !== sizeBytes * 2) {
    throw new Error(`${label} must be ${sizeBytes} bytes (${sizeBytes * 2} hex chars)`)
  }

  return normalized.toLowerCase()
}

export function toBytes(value: string, sizeBytes?: number, label = 'value'): Uint8Array {
  const normalized = strip0x(value.trim())

  if (normalized.length === 0) {
    // Helm uses an empty witness for unsigned script bytes in CLI send-to flow.
    return new Uint8Array(0)
  }

  if (!HEX_REGEX.test(normalized) || normalized.length % 2 !== 0) {
    throw new Error(`${label} must be valid even-length hex`)
  }

  if (sizeBytes !== undefined && normalized.length !== sizeBytes * 2) {
    throw new Error(`${label} must be ${sizeBytes} bytes (${sizeBytes * 2} hex chars)`)
  }

  const output = new Uint8Array(normalized.length / 2)
  for (let i = 0; i < output.length; i += 1) {
    output[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16)
  }
  return output
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function u64be(value: bigint): Uint8Array {
  if (value < 0n || value > 18446744073709551615n) {
    throw new Error('u64 value out of range')
  }

  const out = new Uint8Array(8)
  let remaining = value
  for (let i = 7; i >= 0; i -= 1) {
    out[i] = Number(remaining & 255n)
    remaining >>= 8n
  }
  return out
}

export function usizeBe(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error('usize must be a non-negative integer')
  }

  const asBig = BigInt(value)
  return u64be(asBig)
}
