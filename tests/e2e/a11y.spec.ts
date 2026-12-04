import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import {
  createAndUnlock,
  gotoSend,
  navLink,
  resetStub,
} from './helpers'

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

async function expectNoSeriousViolations(page: Page): Promise<void> {
  await page.waitForTimeout(200)
  // Loaded content fades in. Scanning mid-animation reports a contrast
  // violation for text that is only temporarily translucent, so wait for
  // loading and finite animations to settle before running axe.
  await page.waitForFunction(() => {
    if (document.querySelector('[aria-busy="true"]') !== null) {
      return false
    }
    return document.getAnimations().every((animation) => {
      const timing = animation.effect?.getTiming()
      return timing?.iterations === Infinity || animation.playState !== 'running'
    })
  })
  const results = await new AxeBuilder({ page }).analyze()
  const violations = results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical',
  )
  expect(
    violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([])
}

test('onboarding has no serious axe violations', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Set up Helm Wallet' }),
  ).toBeVisible()
  const setup = await page
    .getByRole('heading', { name: 'Set up Helm Wallet' })
    .boundingBox()
  expect(setup?.width).toBeGreaterThan(300)
  await expectNoSeriousViolations(page)
})

test('core views have no serious axe violations', async ({ page }) => {
  await createAndUnlock(page)
  await expectNoSeriousViolations(page)

  await gotoSend(page)
  await expectNoSeriousViolations(page)

  await navLink(page, 'Receive').click()
  await expect(
    page.getByRole('heading', { name: 'Receive ɛ' }),
  ).toBeVisible()
  await expectNoSeriousViolations(page)

  await navLink(page, 'Activity').click()
  await expect(
    page.getByRole('heading', { name: 'Activity', level: 1 }),
  ).toBeVisible()
  await expectNoSeriousViolations(page)

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', level: 1 }),
  ).toBeVisible()
  await expectNoSeriousViolations(page)
})

test('accounts and settings expose deliberate management and recovery-first order', async ({
  page,
}) => {
  await createAndUnlock(page)

  await page.getByRole('button', { name: /Account 1/ }).click()
  await page.getByRole('link', { name: 'Add account' }).click()
  await expect(
    page.getByRole('heading', { name: 'Accounts', level: 1 }),
  ).toBeVisible()

  const management = page
    .getByRole('button', { name: /Account management for / })
    .first()
  await management.focus()
  await page.keyboard.press('Enter')
  await expect(management).toHaveAttribute('aria-expanded', 'true')
  await expect(management).toBeFocused()
  await expect(
    page.getByRole('button', { name: 'Show private key' }).first(),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Remove account' }).first(),
  ).toBeVisible()
  await expectNoSeriousViolations(page)

  await page
    .getByRole('button', { name: 'Show private key' })
    .first()
    .click()
  const keyDialog = page.getByRole('dialog', { name: 'Show private key' })
  await expect(keyDialog).toBeVisible()
  await expect(keyDialog.getByLabel('Vault password')).toBeFocused()
  await expect(page.getByTestId('revealed-secret')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(keyDialog).toHaveCount(0)
  await expect(management).toBeFocused()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('heading', { name: 'Recovery and backup' }),
  ).toBeVisible()

  const headings = await page
    .locator('main h2')
    .evaluateAll((elements) => elements.map((element) => element.textContent?.trim()))
  const recovery = headings.indexOf('Recovery and backup')
  const appearance = headings.indexOf('Appearance')
  const advanced = headings.indexOf('Advanced mode')
  const danger = headings.indexOf('Danger zone')
  expect(recovery).toBeGreaterThanOrEqual(0)
  expect(appearance).toBeGreaterThan(recovery)
  expect(advanced).toBeGreaterThan(appearance)
  expect(danger).toBeGreaterThan(advanced)
  expect(headings).not.toContain('Connection details')
  await expectNoSeriousViolations(page)

  await page.setViewportSize({ width: 320, height: 900 })
  const reflowsAt320 = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  )
  expect(reflowsAt320).toBe(true)

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await page.setViewportSize({ width: 640, height: 900 })
  const reflowsAt200 = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  )
  expect(reflowsAt200).toBe(true)
})

test('dark theme has no serious axe violations', async ({ page }) => {
  await createAndUnlock(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await navLink(page, 'Home').click()
  await expectNoSeriousViolations(page)
})

test('supports skip navigation, reduced motion, 200% text, and tap targets', async ({
  page,
}) => {
  await createAndUnlock(page)

  const smallTargets = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button, a[href]'))
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => {
        const rect = element.getBoundingClientRect()
        return {
          text: (element.textContent ?? '').trim().slice(0, 40),
          width: rect.width,
          height: rect.height,
        }
      })
      .filter((target) => target.width < 24 || target.height < 24),
  )
  expect(smallTargets).toEqual([])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const duration = await page
    .getByRole('button', { name: 'Lock wallet' })
    .evaluate((element) => getComputedStyle(element).transitionDuration)
  const milliseconds = duration.endsWith('ms')
    ? Number.parseFloat(duration)
    : Number.parseFloat(duration) * 1000
  expect(milliseconds).toBeLessThanOrEqual(1)

  await page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
  })
  await page.keyboard.press('Tab')
  const skipLink = page.getByRole('link', { name: 'Skip to content' })
  await expect(skipLink).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()

  await page.setViewportSize({ width: 640, height: 900 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const overflows = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1,
  )
  expect(overflows).toBe(false)
})
