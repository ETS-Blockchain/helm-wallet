/**
 * Negotiation helpers for the production static handler. Kept pure and separate
 * from `server/index.ts` so the header contract is unit-testable without a
 * listening socket.
 */

export type CompressionEncoding = 'br' | 'gzip'

const HASHED_ASSET = /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/u

/**
 * Vite emits hashed names under `/assets/`. Only those may be cached forever;
 * anything else (index.html, favicon, runtime config) must revalidate.
 */
export function isImmutableAsset(pathname: string): boolean {
  return pathname.startsWith('/assets/') && HASHED_ASSET.test(pathname)
}

/**
 * Picks the best encoding actually advertised by the client. Brotli is
 * preferred because it is materially smaller, but only if the browser says so.
 */
export function selectEncoding(
  acceptEncoding: string | undefined,
): CompressionEncoding | null {
  if (acceptEncoding === undefined) {
    return null
  }
  // One pass over the header: collect every advertised token, and track the ones
  // explicitly rejected with q=0 so they cannot win.
  const accepted = new Set<string>()
  const rejected = new Set<string>()
  for (const part of acceptEncoding.toLowerCase().split(',')) {
    const trimmed = part.trim()
    const token = trimmed.split(';')[0]?.trim() ?? ''
    if (token === '') {
      continue
    }
    accepted.add(token)
    if (/;\s*q=0(?:\.0+)?\s*$/u.test(trimmed)) {
      rejected.add(token)
    }
  }
  if (accepted.has('br') && !rejected.has('br')) {
    return 'br'
  }
  if (accepted.has('gzip') && !rejected.has('gzip')) {
    return 'gzip'
  }
  return null
}

export function cacheControlFor(pathname: string): string {
  return isImmutableAsset(pathname)
    ? 'public, max-age=31536000, immutable'
    : 'no-cache'
}

export function precompressedName(
  filePath: string,
  encoding: CompressionEncoding,
): string {
  return `${filePath}${encoding === 'br' ? '.br' : '.gz'}`
}
