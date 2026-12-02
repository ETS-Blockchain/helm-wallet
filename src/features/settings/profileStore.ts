import { normalizeNodeProfile } from '../../lib/helm/profile'
import type { NodeProfile } from '../../lib/helm/types'
import type { SettingsRepository } from '../../lib/storage/db'
import type { RuntimeConfig } from '../../app/runtimeConfig'

export const NODE_PROFILES_KEY = 'helm.nodeProfiles.v1'
export const SELECTED_PROFILE_KEY = 'helm.selectedProfile.v1'
export const DEDICATED_PROFILE_ID = 'dedicated'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function dedicatedProfileFromConfig(
  config: RuntimeConfig | null,
): NodeProfile | null {
  if (config?.dedicatedNode == null) {
    return null
  }
  return {
    id: DEDICATED_PROFILE_ID,
    name: config.dedicatedNode.name,
    baseUrl: config.dedicatedNode.baseUrl,
    networkLabel: config.dedicatedNode.networkLabel,
    dedicated: true,
  }
}

export function newProfileId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `custom-${globalThis.crypto.randomUUID()}`
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    const suffix = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    return `custom-${suffix}`
  }
  throw new Error('Secure profile ID generation is unavailable.')
}

export async function loadCustomProfiles(
  settings: SettingsRepository,
): Promise<NodeProfile[]> {
  let stored: unknown
  try {
    stored = await settings.get(NODE_PROFILES_KEY)
  } catch {
    return []
  }
  if (!Array.isArray(stored)) {
    return []
  }

  const profiles: NodeProfile[] = []
  const ids = new Set<string>()
  for (const item of stored) {
    if (!isRecord(item)) {
      continue
    }
    try {
      const profile = normalizeNodeProfile(item as unknown as NodeProfile)
      if (profile.dedicated || ids.has(profile.id)) {
        continue
      }
      ids.add(profile.id)
      profiles.push(profile)
    } catch {
      // Skip a stored profile that no longer validates rather than blocking the
      // whole settings view.
    }
  }
  return profiles
}

export async function saveCustomProfiles(
  settings: SettingsRepository,
  profiles: readonly NodeProfile[],
): Promise<void> {
  const normalized = profiles.map((profile) => {
    const next = normalizeNodeProfile(profile)
    if (next.dedicated) {
      throw new Error('The dedicated profile is built in and cannot be saved.')
    }
    return next
  })
  await settings.put(NODE_PROFILES_KEY, normalized)
}

export async function loadSelectedProfileId(
  settings: SettingsRepository,
): Promise<string | null> {
  try {
    const stored = await settings.get(SELECTED_PROFILE_KEY)
    return typeof stored === 'string' && stored.length > 0 ? stored : null
  } catch {
    return null
  }
}

export async function saveSelectedProfileId(
  settings: SettingsRepository,
  id: string | null,
): Promise<void> {
  await settings.put(SELECTED_PROFILE_KEY, id)
}
