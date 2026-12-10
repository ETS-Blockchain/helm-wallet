import { expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

export const STUB_URL = `http://127.0.0.1:${
  process.env.E2E_STUB_PORT ?? process.env.STUB_PORT ?? '3334'
}`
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
  mempool: unknown[]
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

export async function setMempool(
  request: APIRequestContext,
  entries: unknown[],
): Promise<void> {
  const response = await request.post(`${STUB_URL}/__test/mempool`, {
    data: { entries },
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
    page.getByRole('heading', { name: 'Home', level: 1 }),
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
    page.getByRole('heading', { name: 'Send ɛ', level: 2 }),
  ).toBeVisible()
}

export async function preparePayment(
  page: Page,
  amount = '0.25',
): Promise<void> {
  await gotoSend(page)
  await page.getByLabel('To').fill(RECIPIENT)
  await page.getByLabel('Amount').fill(amount)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'You send' }),
  ).toBeVisible()
}

export async function confirmPayment(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click()
}

export async function receiveAddress(page: Page): Promise<string> {
  await navLink(page, 'Receive').click()
  await expect(
    page.getByRole('heading', { name: 'Receive ɛ', level: 2 }),
  ).toBeVisible()
  const value = await page.getByTestId('receive-address').textContent()
  return (value ?? '').trim()
}
