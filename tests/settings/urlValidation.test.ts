import { describe, expect, it } from 'vitest'

import {
  isInsecureNodeUrl,
  validateNodeUrl,
} from '../../src/features/settings/urlValidation'

describe('node URL validation', () => {
  it('accepts http, https, base paths, and IPv6', () => {
    expect(validateNodeUrl('http://127.0.0.1:3333')).toEqual({
      ok: true,
      baseUrl: 'http://127.0.0.1:3333',
    })
    expect(validateNodeUrl(' https://node.example/helm/ ')).toEqual({
      ok: true,
      baseUrl: 'https://node.example/helm',
    })
    expect(validateNodeUrl('http://[::1]:3333/base')).toEqual({
      ok: true,
      baseUrl: 'http://[::1]:3333/base',
    })
    expect(validateNodeUrl('http://helm-node:3333/')).toEqual({
      ok: true,
      baseUrl: 'http://helm-node:3333',
    })
  })

  it('rejects missing schemes, credentials, queries, and fragments', () => {
    expect(validateNodeUrl('node.example:3333').ok).toBe(false)
    expect(validateNodeUrl('ftp://node.example').ok).toBe(false)
    expect(validateNodeUrl('http://user:pass@node.example').ok).toBe(false)
    expect(validateNodeUrl('http://node.example?x=1').ok).toBe(false)
    expect(validateNodeUrl('http://node.example#frag').ok).toBe(false)
    expect(validateNodeUrl('').ok).toBe(false)
  })

  it('rejects encoded separators, dot segments, and control characters', () => {
    expect(validateNodeUrl('http://node.example/a%2fb').ok).toBe(false)
    expect(validateNodeUrl('http://node.example/a%5cb').ok).toBe(false)
    expect(validateNodeUrl('http://node.example/../admin').ok).toBe(false)
    expect(validateNodeUrl('http://node.example/%2e%2e/admin').ok).toBe(false)
    expect(validateNodeUrl('http://node.example/\u0000').ok).toBe(false)
  })

  it('rejects overlong URLs with a bounded message', () => {
    const result = validateNodeUrl(`http://node.example/${'a'.repeat(2_100)}`)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain('2048')
    }
  })

  it('flags insecure HTTP for the UI warning', () => {
    expect(isInsecureNodeUrl('http://127.0.0.1:3333')).toBe(true)
    expect(isInsecureNodeUrl('https://node.example')).toBe(false)
    expect(isInsecureNodeUrl('not a url')).toBe(false)
  })
})
