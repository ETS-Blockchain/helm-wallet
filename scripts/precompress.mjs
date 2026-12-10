#!/usr/bin/env node
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const ASSETS_DIR = resolve(process.cwd(), 'dist/assets')
const COMPRESSIBLE = ['.js', '.css']

function compressedName(name, extension) {
  // Vite copies an explicit `.gz`/`.br` sibling, so keep it next to the source.
  return `${name}${extension}`
}

const names = readdirSync(ASSETS_DIR).sort()
let written = 0
for (const name of names) {
  if (!COMPRESSIBLE.some((extension) => name.endsWith(extension))) {
    continue
  }
  const source = join(ASSETS_DIR, name)
  const body = readFileSync(source)
  // Idempotent: always overwrite so a rebuild never serves stale bytes.
  writeFileSync(
    join(ASSETS_DIR, compressedName(name, '.gz')),
    gzipSync(body, { level: 9 }),
  )
  writeFileSync(
    join(ASSETS_DIR, compressedName(name, '.br')),
    brotliCompressSync(body, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
      },
    }),
  )
  written += 1
}

if (written === 0) {
  console.error(`No compressible assets found in ${ASSETS_DIR}. Run vite build first.`)
  process.exit(1)
}

// Drop artifacts from earlier builds so dist never carries orphaned siblings.
for (const name of readdirSync(ASSETS_DIR)) {
  if (name.endsWith('.gz') || name.endsWith('.br')) {
    const base = join(ASSETS_DIR, name.replace(/\.(gz|br)$/u, ''))
    try {
      readFileSync(base)
    } catch {
      rmSync(join(ASSETS_DIR, name), { force: true })
    }
  }
}

console.log(`Precompressed ${written} asset(s) with gzip and brotli.`)
