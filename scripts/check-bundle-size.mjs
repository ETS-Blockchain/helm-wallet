#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIST_DIR = resolve(process.cwd(), 'dist')
const ASSETS_DIR = join(DIST_DIR, 'assets')
const budgetArg = process.argv.indexOf('--budget')
const budgetPath = resolve(
  process.cwd(),
  budgetArg === -1 ? 'scripts/bundle-budget.json' : process.argv[budgetArg + 1],
)

const budget = JSON.parse(readFileSync(budgetPath, 'utf8'))

/**
 * Eager assets are the ones index.html loads up front. Lazy chunks are only
 * fetched when a feature opens, so gating on the total would make splitting
 * code look like a regression. Eager is the cold-start cost.
 */
function eagerNames() {
  const html = readFileSync(join(DIST_DIR, 'index.html'), 'utf8')
  const names = new Set()
  for (const match of html.matchAll(/\/assets\/([A-Za-z0-9._-]+\.(?:js|css))/gu)) {
    names.add(match[1])
  }
  return names
}

const eager = eagerNames()
if (eager.size === 0) {
  console.error('index.html references no assets. Run npm run build first.')
  process.exit(1)
}

const all = readdirSync(ASSETS_DIR).sort()
const rows = []
const totals = { eagerJs: 0, lazyJs: 0, css: 0 }

for (const name of all) {
  const isJs = name.endsWith('.js')
  const isCss = name.endsWith('.css')
  if (!isJs && !isCss) {
    continue
  }
  const raw = readFileSync(join(ASSETS_DIR, name))
  const gzip = gzipSync(raw, { level: 9 }).length
  const kind = isCss ? 'css' : eager.has(name) ? 'eager' : 'lazy'
  if (kind === 'css') {
    totals.css += gzip
  } else if (kind === 'eager') {
    totals.eagerJs += gzip
  } else {
    totals.lazyJs += gzip
  }
  rows.push({ name, kind, raw: raw.length, gzip })
}

for (const row of rows) {
  console.log(
    `${row.kind.padEnd(5)} ${String(row.gzip).padStart(8)} B gzip  ${String(row.raw).padStart(8)} B raw  ${row.name}`,
  )
}
console.log(`eager js ${totals.eagerJs} B gzip (budget ${budget.eagerJs})`)
console.log(`lazy  js ${totals.lazyJs} B gzip (reported only)`)
console.log(`css      ${totals.css} B gzip (budget ${budget.css})`)

const failures = []
if (totals.eagerJs > budget.eagerJs) {
  failures.push(`eager js ${totals.eagerJs} B exceeds budget ${budget.eagerJs} B`)
}
if (totals.css > budget.css) {
  failures.push(`css ${totals.css} B exceeds budget ${budget.css} B`)
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`FAIL ${failure}`)
  }
  process.exit(1)
}
console.log('OK eager bundle within budget')
