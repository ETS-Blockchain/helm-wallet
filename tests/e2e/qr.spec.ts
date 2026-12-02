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
