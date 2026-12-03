import { describe, expect, it, vi } from 'vitest'

import {
  acknowledgeBackupRevision,
  checkBackupReminder,
  readBackupReminder,
  writeBackupReminder,
} from '../../src/features/vault/backupReminder'
import { BACKUP_REMINDER_KEY } from '../../src/lib/storage/db'
import type { Hex32 } from '../../src/lib/helm/types'

const REVISION_A = 'aa'.repeat(32) as Hex32
const REVISION_B = 'bb'.repeat(32) as Hex32
const ACKNOWLEDGED_AT = '2026-12-03T10:00:00.000Z'

function makeSettings(initial?: unknown) {
  const values = new Map<string, unknown>()
  if (initial !== undefined) {
    values.set(BACKUP_REMINDER_KEY, initial)
  }
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key)),
    put: vi.fn(async (key: string, value: unknown) => {
      values.set(key, value)
    }),
    clear: vi.fn(async () => {
      values.clear()
    }),
  }
}

function revisionSource(revision: Hex32) {
  return {
    currentBackupRevision: vi.fn(async () => revision),
  }
}

describe('backup reminder', () => {
  it('remains active when no acknowledgment exists', async () => {
    const settings = makeSettings()
    const state = await checkBackupReminder(settings, revisionSource(REVISION_A))

    expect(state).toEqual({
      reminder: null,
      currentRevision: REVISION_A,
      active: true,
    })
  })

  it('is inactive only when the acknowledgment matches the current revision', async () => {
    const settings = makeSettings({
      version: 1,
      vaultRevision: REVISION_A,
      acknowledgedAt: ACKNOWLEDGED_AT,
    })

    await expect(
      checkBackupReminder(settings, revisionSource(REVISION_A)),
    ).resolves.toMatchObject({ active: false })

    await expect(
      checkBackupReminder(settings, revisionSource(REVISION_B)),
    ).resolves.toMatchObject({ active: true })
  })

  it('ignores malformed reminders instead of trusting them', async () => {
    const settings = makeSettings({ version: 2, vaultRevision: REVISION_A })

    await expect(readBackupReminder(settings)).resolves.toBeNull()
    await expect(
      checkBackupReminder(settings, revisionSource(REVISION_A)),
    ).resolves.toMatchObject({ active: true })
  })

  it('writes an acknowledgment only when the exported revision still matches', async () => {
    const matchingSettings = makeSettings()
    const matching = await acknowledgeBackupRevision(
      matchingSettings,
      revisionSource(REVISION_A),
      REVISION_A,
      () => Date.parse(ACKNOWLEDGED_AT),
    )

    expect(matching).toMatchObject({
      acknowledged: true,
      currentRevision: REVISION_A,
    })
    expect(matchingSettings.values.get(BACKUP_REMINDER_KEY)).toEqual({
      version: 1,
      vaultRevision: REVISION_A,
      acknowledgedAt: ACKNOWLEDGED_AT,
    })

    const changedSettings = makeSettings()
    const changed = await acknowledgeBackupRevision(
      changedSettings,
      revisionSource(REVISION_B),
      REVISION_A,
    )

    expect(changed).toMatchObject({
      acknowledged: false,
      currentRevision: REVISION_B,
    })
    expect(changedSettings.put).not.toHaveBeenCalled()
    expect(changedSettings.values.has(BACKUP_REMINDER_KEY)).toBe(false)
  })

  it('accepts a fresh acknowledgment after the account list changes', async () => {
    const settings = makeSettings()
    const source = revisionSource(REVISION_A)

    await acknowledgeBackupRevision(
      settings,
      source,
      REVISION_A,
      () => Date.parse(ACKNOWLEDGED_AT),
    )
    await expect(checkBackupReminder(settings, source)).resolves.toMatchObject({
      active: false,
    })

    source.currentBackupRevision.mockResolvedValue(REVISION_B)
    await expect(checkBackupReminder(settings, source)).resolves.toMatchObject({
      active: true,
    })

    await writeBackupReminder(settings, {
      version: 1,
      vaultRevision: REVISION_B,
      acknowledgedAt: ACKNOWLEDGED_AT,
    })
    await expect(checkBackupReminder(settings, source)).resolves.toMatchObject({
      active: false,
    })
  })
})
