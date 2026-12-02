import { describe, expect, it, vi } from 'vitest'

import {
  THEME_STORAGE_KEY,
  applyTheme,
  isThemePreference,
  readThemePreference,
  resolveTheme,
  systemPrefersDark,
  writeThemePreference,
} from '../../src/app/theme'

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    values,
  }
}

function fakeRoot() {
  const classes = new Set<string>()
  return {
    classes,
    classList: {
      toggle(name: string, force?: boolean) {
        if (force === true) {
          classes.add(name)
          return true
        }
        if (force === false) {
          classes.delete(name)
          return false
        }
        if (classes.has(name)) {
          classes.delete(name)
          return false
        }
        classes.add(name)
        return true
      },
    },
  }
}

describe('theme preference', () => {
  it('resolves explicit and system preferences', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('reads only known stored values and defaults to system', () => {
    const storage = fakeStorage({ [THEME_STORAGE_KEY]: 'dark' })
    expect(readThemePreference(storage)).toBe('dark')
    expect(readThemePreference(fakeStorage({ [THEME_STORAGE_KEY]: 'sepia' }))).toBe(
      'system',
    )
    expect(readThemePreference(fakeStorage())).toBe('system')
  })

  it('survives storage failures', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readThemePreference(throwing)).toBe('system')
    expect(() => writeThemePreference('dark', throwing)).not.toThrow()
    expect(isThemePreference('dark')).toBe(true)
    expect(isThemePreference('sepia')).toBe(false)
  })

  it('writes and applies the resolved theme', () => {
    const storage = fakeStorage()
    writeThemePreference('light', storage)
    expect(storage.values.get(THEME_STORAGE_KEY)).toBe('light')

    const root = fakeRoot()
    applyTheme('dark', root)
    expect(root.classes.has('dark')).toBe(true)
    applyTheme('light', root)
    expect(root.classes.has('dark')).toBe(false)
  })

  it('reads the system preference through matchMedia', () => {
    const matchMedia = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('window', { matchMedia })
    expect(systemPrefersDark()).toBe(true)
    vi.unstubAllGlobals()
  })
})
