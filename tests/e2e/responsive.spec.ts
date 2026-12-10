import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import {
  createAndUnlock,
  gotoSend,
  resetStub,
  setStubMode,
} from './helpers'

const WIDTHS = [320, 360, 390, 768, 1024, 1440]
const VIEWS = ['home', 'send', 'receive', 'activity', 'accounts', 'settings']

/** True when the page fits the viewport without a horizontal scrollbar. */
async function fitsWidth(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  )
}

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

test('no view scrolls horizontally between 320px and 1440px', async ({
  page,
}) => {
  await createAndUnlock(page)

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    for (const view of VIEWS) {
      await page.evaluate((id) => {
        window.location.hash = `#/${id}`
      }, view)
      await page.waitForTimeout(150)
      expect(
        await fitsWidth(page),
        `${view} at ${width}px overflows the viewport`,
      ).toBe(true)
    }
  }
})

test('a long balance shrinks instead of overflowing the page', async ({
  page,
  request,
}) => {
  await createAndUnlock(page)
  await setStubMode(request, 'success', { amount: 123_456_789_012_345 })
  await page.getByRole('button', { name: 'Refresh balance' }).click()
  await expect(page.getByTestId('home-balance-amount')).toContainText(
    '123,456,789.012345',
  )

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    await page.waitForTimeout(150)
    expect(
      await fitsWidth(page),
      `the balance overflows at ${width}px`,
    ).toBe(true)
  }
})

test('every dialog stays inside a short landscape viewport', async ({ page }) => {
  await createAndUnlock(page)
  await page.setViewportSize({ width: 667, height: 375 })

  await gotoSend(page)
  await page.getByRole('button', { name: 'Scan' }).click()
  const panel = page.getByRole('dialog', { name: 'Scan an address' })
  await expect(panel).toBeVisible()

  const geometry = await panel.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      top: rect.top,
      bottom: rect.bottom,
      viewport: window.innerHeight,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    }
  })
  expect(geometry.top).toBeGreaterThanOrEqual(0)
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewport + 1)
  // Content taller than the panel has to stay reachable by scrolling.
  const fits = geometry.scrollHeight <= geometry.clientHeight + 1
  expect(
    fits || geometry.overflowY === 'auto' || geometry.overflowY === 'scroll',
  ).toBe(true)

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('touch targets in the shell are at least 44px on a phone', async ({
  page,
}) => {
  await createAndUnlock(page)
  await page.setViewportSize({ width: 360, height: 740 })

  const small = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('header button, header a[href], main a[href], main button'),
    )
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => {
        const rect = element.getBoundingClientRect()
        return {
          label:
            element.getAttribute('aria-label') ??
            (element.textContent ?? '').trim().slice(0, 30),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        }
      })
      .filter((target) => target.width < 44 || target.height < 44),
  )
  expect(small).toEqual([])
})
