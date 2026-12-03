import { expect, test } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

import { createAndUnlock, receiveAddress, resetStub } from './helpers'

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

test('decodes the rendered QR to the exact raw address', async ({ page }) => {
  await createAndUnlock(page)
  const address = await receiveAddress(page)

  const buffer = await page
    .getByRole('img', { name: /QR code for account address/ })
    .screenshot()
  const png = PNG.sync.read(buffer)
  const decoded = jsQR(
    new Uint8ClampedArray(png.data),
    png.width,
    png.height,
  )

  expect(decoded).not.toBeNull()
  expect(decoded?.data).toBe(address)
})

test('keeps the full QR and copy action above the fold at 390x844', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await createAndUnlock(page)
  await receiveAddress(page)

  const qr = page.getByRole('img', { name: /QR code for account address/ })
  const copy = page.getByRole('button', { name: 'Copy address' })

  await expect(qr).toBeInViewport({ ratio: 1 })
  await expect(copy).toBeInViewport({ ratio: 1 })

  const box = await qr.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.width).toBeGreaterThanOrEqual(176)
  expect(box?.width).toBeLessThanOrEqual(192)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('reflows without horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await createAndUnlock(page)
  await receiveAddress(page)

  const address = page.getByTestId('receive-address')
  const copy = page.getByRole('button', { name: 'Copy address' })
  await expect(address).toBeVisible()
  await expect(copy).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)

  const addressBox = await address.boundingBox()
  expect(addressBox).not.toBeNull()
  expect(addressBox?.width).toBeLessThanOrEqual(320)
})
