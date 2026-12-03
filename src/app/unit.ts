import type { AmountUnit } from '../lib/helm/units'

export type UnitPreference = AmountUnit

export const UNIT_STORAGE_KEY = 'helm.unit.v1'

export function isUnitPreference(value: unknown): value is UnitPreference {
  return value === 'helm' || value === 'micro'
}

export function readUnitPreference(
  storage?: Pick<Storage, 'getItem'>,
): UnitPreference {
  try {
    const target =
      storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    const value = target?.getItem(UNIT_STORAGE_KEY)
    return isUnitPreference(value) ? value : 'helm'
  } catch {
    return 'helm'
  }
}

export function writeUnitPreference(
  preference: UnitPreference,
  storage?: Pick<Storage, 'setItem'>,
): void {
  try {
    const target =
      storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    target?.setItem(UNIT_STORAGE_KEY, preference)
  } catch {
    // A private or quota-limited browser may reject storage; the in-memory
    // preference still applies for this tab.
  }
}
