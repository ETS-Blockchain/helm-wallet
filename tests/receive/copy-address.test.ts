import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyAddress } from '../../src/features/receive/copyAddress'

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'clipboard', {
    value: undefined,
    configurable: true,
  })
})

describe('copy address', () => {
  it('uses the Clipboard API when available', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    await copyAddress('ab'.repeat(32))
    expect(writeText).toHaveBeenCalledWith('ab'.repeat(32))
  })

  it('falls back to a temporary textarea when the API is missing', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    const execCommand = vi.fn(() => true)
    Object.defineProperty(document, 'execCommand', {
      value: execCommand,
      configurable: true,
    })

    await copyAddress('cd'.repeat(32))
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('rejects when the fallback copy fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    Object.defineProperty(document, 'execCommand', {
      value: vi.fn(() => false),
      configurable: true,
    })

    await expect(copyAddress('ef'.repeat(32))).rejects.toThrow(/copy failed/i)
    expect(document.querySelector('textarea')).toBeNull()
  })
})
