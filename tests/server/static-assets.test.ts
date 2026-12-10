import { describe, expect, it } from 'vitest'

import {
  cacheControlFor,
  isImmutableAsset,
  precompressedName,
  selectEncoding,
} from '../../server/static-assets'

describe('static asset negotiation', () => {
  it('treats only hashed /assets/ files as immutable', () => {
    expect(isImmutableAsset('/assets/index-B5BhPH-9.js')).toBe(true)
    expect(isImmutableAsset('/assets/jsQR-BRlzZw5R.js')).toBe(true)
    expect(isImmutableAsset('/assets/index-CL0t65G8.css')).toBe(true)
  })

  it('does not treat unhashed paths as immutable', () => {
    expect(isImmutableAsset('/')).toBe(false)
    expect(isImmutableAsset('/index.html')).toBe(false)
    expect(isImmutableAsset('/favicon.svg')).toBe(false)
    expect(isImmutableAsset('/assets/plain.js')).toBe(false)
  })

  it('sets immutable caching on hashed assets and no-cache elsewhere', () => {
    expect(cacheControlFor('/assets/index-B5BhPH-9.js')).toBe(
      'public, max-age=31536000, immutable',
    )
    expect(cacheControlFor('/index.html')).toBe('no-cache')
    expect(cacheControlFor('/')).toBe('no-cache')
  })

  it('prefers brotli, falls back to gzip, and honours q=0', () => {
    expect(selectEncoding('gzip, deflate, br')).toBe('br')
    expect(selectEncoding('gzip')).toBe('gzip')
    expect(selectEncoding('br;q=0, gzip')).toBe('gzip')
    expect(selectEncoding('identity')).toBe(null)
    expect(selectEncoding(undefined)).toBe(null)
  })

  it('builds the precompressed sibling name', () => {
    expect(precompressedName('/dist/assets/index-abc12345.js', 'br')).toBe(
      '/dist/assets/index-abc12345.js.br',
    )
    expect(precompressedName('/dist/assets/index-abc12345.js', 'gzip')).toBe(
      '/dist/assets/index-abc12345.js.gz',
    )
  })
})
