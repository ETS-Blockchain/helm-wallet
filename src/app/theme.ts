export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'helm.theme.v1'

const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system']

export function isThemePreference(value: unknown): value is ThemePreference {
  return (
    typeof value === 'string' &&
    (THEME_PREFERENCES as readonly string[]).includes(value)
  )
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light'
  }
  return preference
}

export function readThemePreference(
  storage?: Pick<Storage, 'getItem'>,
): ThemePreference {
  try {
    const target =
      storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    const value = target?.getItem(THEME_STORAGE_KEY)
    return isThemePreference(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

export function writeThemePreference(
  preference: ThemePreference,
  storage?: Pick<Storage, 'setItem'>,
): void {
  try {
    const target =
      storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    target?.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // A private or quota-limited browser may reject storage; the in-memory
    // preference still applies for this tab.
  }
}

export interface ThemeRoot {
  classList: {
    toggle(name: string, force?: boolean): boolean
  }
}

export function applyTheme(
  theme: ResolvedTheme,
  root?: ThemeRoot | null,
): void {
  const target =
    root ??
    (typeof document === 'undefined'
      ? null
      : (document.documentElement as unknown as ThemeRoot))
  if (target === null) {
    return
  }
  target.classList.toggle('dark', theme === 'dark')
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  )
}
