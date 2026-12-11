#!/usr/bin/env node
/**
 * Rasterises the PNG icons from the committed SVGs so the two cannot drift:
 *
 *   public/favicon.svg    -> public/favicon-32.png       32x32, corners transparent
 *   public/logo-tile.svg  -> public/apple-touch-icon.png 180x180, full bleed
 *
 * Run `npm run icons` after changing either SVG.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { PNG } from 'pngjs'

const PUBLIC_DIR = resolve(process.cwd(), 'public')
const TILE_FILL = '#0B1F3A'

const TARGETS = [
  { source: 'favicon.svg', output: 'favicon-32.png', size: 32, fullBleed: false },
  { source: 'logo-tile.svg', output: 'apple-touch-icon.png', size: 180, fullBleed: true },
]

/**
 * The icon SVGs carry a viewBox and no width, so the renderer needs an
 * explicit size. The full-bleed icon is drawn on the tile's own fill: iOS
 * applies its own mask, so the rounded corners must not stay transparent.
 */
function documentFor(target) {
  const svg = readFileSync(join(PUBLIC_DIR, target.source), 'utf8').replace(
    '<svg ',
    `<svg width="${target.size}" height="${target.size}" `,
  )
  const background = target.fullBleed ? TILE_FILL : 'transparent'
  return `<!doctype html><html><body style="margin:0;background:${background}">${svg}</body></html>`
}

function problems(png, target) {
  const found = []
  if (png.width !== target.size || png.height !== target.size) {
    found.push(`expected ${target.size}x${target.size}, got ${png.width}x${png.height}`)
  }
  let transparent = 0
  for (let alpha = 3; alpha < png.data.length; alpha += 4) {
    if (png.data[alpha] === 0) transparent++
  }
  const centre = (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * 4
  if (png.data[centre + 3] !== 255) found.push('the centre of the icon is not opaque')
  if (target.fullBleed) {
    if (transparent > 0) found.push(`${transparent} transparent pixels in a full-bleed icon`)
  } else if (png.data[3] !== 0) {
    found.push('the tile corner is not transparent')
  }
  return found
}

let browser
try {
  browser = await chromium.launch()
} catch (error) {
  console.error('Could not start Chromium. Run `npx playwright install chromium` first.')
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const page = await browser.newPage({ deviceScaleFactor: 1 })
const failures = []

for (const target of TARGETS) {
  await page.setViewportSize({ width: target.size, height: target.size })
  await page.setContent(documentFor(target))
  const shot = await page.screenshot({ omitBackground: !target.fullBleed })
  const png = PNG.sync.read(shot)
  const found = problems(png, target)

  if (found.length > 0) {
    for (const problem of found) failures.push(`${target.output}: ${problem}`)
    continue
  }

  // iOS masks the icon itself, so the alpha channel it would ignore is dropped.
  const written = target.fullBleed
    ? PNG.sync.write(png, { colorType: 2, inputHasAlpha: true })
    : PNG.sync.write(png)
  writeFileSync(join(PUBLIC_DIR, target.output), written)
  console.log(
    `${target.output.padEnd(22)} ${png.width}x${png.height}  ${String(written.length).padStart(6)} B  from ${target.source}`,
  )
}

await browser.close()

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`)
  process.exit(1)
}
console.log('OK icons rasterised from the committed SVGs')
