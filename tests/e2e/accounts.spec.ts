import { expect, test } from '@playwright/test'

import {
  createAndUnlock,
  receiveAddress,
  resetStub,
} from './helpers'

async function gotoAccounts(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    window.location.hash = '#/accounts'
  })
  await page.getByRole('heading', { name: 'Accounts', level: 1 }).waitFor()
}

test.beforeEach(async ({ request }) => {
  await resetStub(request)
})

test('adds, selects, renames, and deletes a second account', async ({
  page,
}) => {
  await createAndUnlock(page)
  const firstAddress = await receiveAddress(page)

  await gotoAccounts(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel('Account name').fill('Second')
  await page.getByRole('button', { name: 'Create new account' }).click()
  await expect(page.getByRole('radio', { name: /Second/ })).toBeVisible()

  await page.getByRole('radio', { name: /Second/ }).check()
  await page.evaluate(() => {
    window.location.hash = '#/receive'
  })
  const secondAddress = (
    await page.getByTestId('receive-address').textContent()
  )?.trim()
  expect(secondAddress).toMatch(/^[0-9a-f]{64}$/)
  expect(secondAddress).not.toBe(firstAddress)

  await gotoAccounts(page)
  const secondRow = page.locator('li').filter({ hasText: 'Second' })
  await secondRow.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('New account name').fill('Renamed')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('radio', { name: /Renamed/ })).toBeVisible()

  const renamedRow = page.locator('li').filter({ hasText: 'Renamed' })
  await renamedRow.getByRole('button', { name: /Account management for / }).click()
  await page.getByRole('button', { name: 'Remove account' }).click()
  await page.getByRole('button', { name: 'Remove account permanently' }).click()
  await expect(page.getByText('Renamed')).toHaveCount(0)
})
