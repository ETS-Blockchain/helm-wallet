import { expect, test } from '@playwright/test'

import { PASSWORD, navLink, resetStub } from './helpers'

const SECRET = '11'.repeat(32)
const EXPECTED_ADDRESS = '6f51df77b0b1f6ad4175862113589244a0b9fd783f1ee67a3be17a40b4d7bac9'

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

test('restores a raw secret to its exact derived address', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Restore secret' }).click()
  await expect(
    page.getByRole('heading', { name: 'Restore from a raw secret' }),
  ).toBeVisible()

  await page.getByLabel('Account name').fill('Imported')
  await page.getByLabel('Raw secret key').fill(SECRET)
  await page.getByLabel('New vault password').fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Restore raw secret' }).click()

  await expect(
    page.getByRole('heading', { name: 'Wallet restored' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Unlock wallet' }).click()
  await page.getByLabel('Vault password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Wallet overview' }),
  ).toBeVisible()

  await navLink(page, 'Receive').click()
  await expect(page.getByTestId('receive-address')).toHaveText(
    EXPECTED_ADDRESS,
  )
})
