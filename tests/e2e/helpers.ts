import { expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

export const STUB_URL = 'http://127.0.0.1:3334'
export const PASSWORD = 'correct horse battery'
export const RECIPIENT = 'cc'.repeat(32)

export interface StubState {
  mode: string
  amount: number
  confirmations: number
  transactionPosts: number
  transactions: string[]
  infoRequests: number
  outputRequests: number
}

export async function resetStub(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${STUB_URL}/__test/reset`)
  expect(response.ok()).toBe(true)
}

export async function setStubMode(
  request: APIRequestContext,
  mode: string,
  extra: { amount?: number; confirmations?: number } = {},
): Promise<void> {
  const response = await request.post(`${STUB_URL}/__test/mode`, {
    data: { mode, ...extra },
  })
  expect(response.ok()).toBe(true)
}

export async function setConfirmations(
  request: APIRequestContext,
  count: number,
): Promise<void> {
  const response = await request.post(`${STUB_URL}/__test/confirm`, {
    data: { count },
  })
  expect(response.ok()).toBe(true)
}

export async function getStubState(
  request: APIRequestContext,
): Promise<StubState> {
  const response = await request.get(`${STUB_URL}/__test/state`)
  expect(response.ok()).toBe(true)
  return (await response.json()) as StubState
}

export async function createAndUnlock(page: Page): Promise<void> {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Set up Helm Wallet' }),
  ).toBeVisible()
  await page.getByLabel('Vault password').fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create wallet' }).click()
  await expect(
    page.getByRole('heading', { name: 'Wallet created' }),
  ).toBeVisible()
  await unlockForm(page)
}

export async function unlockExisting(page: Page): Promise<void> {
  await page.goto('/')
  await unlockForm(page)
}

async function unlockForm(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { name: 'Unlock your wallet' }),
  ).toBeVisible()
  await page.getByLabel('Vault password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Wallet overview' }),
  ).toBeVisible()
}

export function navLink(page: Page, name: string) {
  return page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name, exact: true })
}

export async function gotoSend(page: Page): Promise<void> {
  await navLink(page, 'Send').click()
  await expect(
    page.getByRole('heading', { name: 'Send units' }),
  ).toBeVisible()
}

export async function preparePayment(
  page: Page,
  amount = '1000',
): Promise<void> {
  await gotoSend(page)
  await page.getByLabel('Recipient address').fill(RECIPIENT)
  await page.getByLabel('Amount (Helm units)').fill(amount)
  await page.getByRole('button', { name: 'Review payment' }).click()
  await expect(
    page.getByRole('heading', { name: 'Review payment' }),
  ).toBeVisible()
}

export async function confirmPayment(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Confirm and send' }).click()
}

export async function receiveAddress(page: Page): Promise<string> {
  await navLink(page, 'Receive').click()
  await expect(
    page.getByRole('heading', { name: 'Receive units' }),
  ).toBeVisible()
  const value = await page.getByTestId('receive-address').textContent()
  return (value ?? '').trim()
}
