import { expect, test } from '@playwright/test'

import { createAndUnlock, gotoSend, setStubMode } from './helpers'

test('surfaces a quarantined node and blocks sending', async ({
  page,
  request,
}) => {
  await setStubMode(request, 'quarantine')
  await createAndUnlock(page)

  await expect(page.getByText(/needs a reindex/i)).toBeVisible()

  await gotoSend(page)
  await expect(page.getByText(/wallet service is updating/i)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review' })).toBeDisabled()
})
