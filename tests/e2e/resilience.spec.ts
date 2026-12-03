import { expect, test } from '@playwright/test'

import {
  PASSWORD,
  createAndUnlock,
  gotoSend,
  navLink,
  resetStub,
} from './helpers'

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

test('shows offline states and disables payment preparation', async ({
  page,
}) => {
  await createAndUnlock(page)
  await page.context().setOffline(true)

  await gotoSend(page)
  await expect(
    page.getByText(/You're offline. Sending is paused/i),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Review', exact: true }),
  ).toBeDisabled()

  await navLink(page, 'Activity').click()
  await expect(
    page.getByText(/Confirmation checks and balance refresh are paused/),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Refresh', exact: true }),
  ).toBeDisabled()

  await page.context().setOffline(false)
})

test('propagates lock and deletion across tabs', async ({ context, page }) => {
  await createAndUnlock(page)
  const second = await context.newPage()
  await second.goto('/')
  await expect(
    second.getByRole('heading', { name: 'Unlock your wallet' }),
  ).toBeVisible()
  await second.getByLabel('Vault password').fill(PASSWORD)
  await second.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    second.getByRole('heading', { name: 'Home', level: 1 }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Lock wallet' }).click()
  await expect(
    second.getByRole('heading', { name: 'Unlock your wallet' }),
  ).toBeVisible()

  await page.getByLabel('Vault password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Home', level: 1 }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Delete vault' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete this vault' })
  await dialog.getByLabel('Vault password').fill(PASSWORD)
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Delete vault' }).click()

  await expect(
    page.getByRole('heading', { name: 'Set up Helm Wallet' }),
  ).toBeVisible()
  await expect(
    second.getByRole('heading', { name: 'Set up Helm Wallet' }),
  ).toBeVisible()
})
