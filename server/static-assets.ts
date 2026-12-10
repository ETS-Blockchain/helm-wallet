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
  const accepted = acceptEncoding
    .toLowerCase()
    .split(',')
    .map((part) => part.trim().split(';')[0]?.trim() ?? '')
  // An explicit q=0 for the preferred encoding must fall through.
  const rejected = new Set(
    acceptEncoding
      .toLowerCase()
      .split(',')
      .map((part) => part.trim())
      .filter((part) => /;\s*q=0(?:\.0+)?\s*$/u.test(part))
      .map((part) => part.split(';')[0]?.trim() ?? ''),
  )
  if (accepted.includes('br') && !rejected.has('br')) {
    return 'br'
  }
  if (accepted.includes('gzip') && !rejected.has('gzip')) {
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
