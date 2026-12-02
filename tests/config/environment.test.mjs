import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { checkEnv } from '../../scripts/check-env.mjs'

const fixtures = []

function makeFixture({ env = '\n', tracked = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'helm-wallet-env-'))
  fixtures.push(root)
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  writeFileSync(join(root, '.env.example'), 'EXAMPLE=1\n')
  writeFileSync(join(root, '.gitignore'), '.env\n.env.*\n!.env.example\n')
  execFileSync('git', ['add', '.env.example', '.gitignore'], { cwd: root })
  if (env !== null) {
    writeFileSync(join(root, '.env'), env)
  }
  if (tracked) {
    execFileSync('git', ['add', '--force', '.env'], { cwd: root })
  }
  return root
}

function checksum(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

afterEach(() => {
  for (const root of fixtures.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('local environment safety', () => {
  it('preserves the real repository environment', () => {
    expect(() => checkEnv()).not.toThrow()
  })

  it('requires a local file when none was created by setup', () => {
    const root = makeFixture({ env: null })
    expect(existsSync(join(root, '.env'))).toBe(false)
    expect(() => checkEnv(root)).toThrow('.env must exist locally')
  })

  it('rejects a tracked environment file', () => {
    const root = makeFixture({ tracked: true })
    expect(() => checkEnv(root)).toThrow('.env must not be tracked by Git')
  })

  it('preserves bytes across repeated setup checks', () => {
    const root = makeFixture({ env: 'LOCAL_ONLY=value\n' })
    const path = join(root, '.env')
    const before = checksum(path)
    checkEnv(root)
    checkEnv(root)
    expect(checksum(path)).toBe(before)
  })

  it('ignores local variants while allowing the example file', () => {
    const root = makeFixture()
    for (const path of ['.env.local', '.env.production']) {
      expect(execFileSync('git', ['check-ignore', path], { cwd: root, encoding: 'utf8' }).trim()).toBe(path)
    }
    expect(() => execFileSync('git', ['check-ignore', '.env.example'], { cwd: root })).toThrow()
  })
})
