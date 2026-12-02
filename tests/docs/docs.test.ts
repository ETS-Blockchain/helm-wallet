import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const PACKAGE = JSON.parse(
  readFileSync(resolve(ROOT, 'package.json'), 'utf8'),
) as { scripts: Record<string, string> }
const DOCS = [
  'README.md',
  'docs/user-guide.md',
  'docs/security.md',
  'docs/troubleshooting.md',
  'docs/release.md',
]
const ENV_EXAMPLE = readFileSync(resolve(ROOT, '.env.example'), 'utf8')

function read(doc: string): string {
  return readFileSync(resolve(ROOT, doc), 'utf8')
}

describe('documentation consistency', () => {
  it('references only configured npm scripts', () => {
    const scripts = new Set<string>()
    for (const doc of DOCS) {
      for (const match of read(doc).matchAll(/npm run ([a-z][a-z0-9:-]*)/gu)) {
        scripts.add(match[1]!)
      }
    }
    for (const script of scripts) {
      expect(PACKAGE.scripts[script], `missing package script: ${script}`).toBeDefined()
    }
    expect(PACKAGE.scripts['test:e2e']).toBeDefined()
  })

  it('keeps relative links resolvable', () => {
    for (const doc of DOCS) {
      const directory = dirname(resolve(ROOT, doc))
      for (const match of read(doc).matchAll(/\]\(([^)\s]+)\)/gu)) {
        const target = match[1]!
        if (
          target.startsWith('http://') ||
          target.startsWith('https://') ||
          target.startsWith('#') ||
          target.startsWith('mailto:')
        ) {
          continue
        }
        const withoutFragment = target.split('#')[0]!
        expect(
          existsSync(resolve(directory, withoutFragment)),
          `${doc}: broken link ${target}`,
        ).toBe(true)
      }
    }
  })

  it('documents only environment variables present in .env.example', () => {
    const readme = read('README.md')
    for (const match of readme.matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gmu)) {
      expect(
        ENV_EXAMPLE,
        `missing .env.example variable: ${match[1]}`,
      ).toContain(`${match[1]}=`)
    }
  })

  it('has no stale legacy-UI release warning', () => {
    const readme = read('README.md')
    expect(readme).not.toMatch(/Do not use the current UI/i)
    expect(readme).not.toContain('src/App.tsx')
  })

  it('requires credential revocation and no implicit history rewrite', () => {
    const release = read('docs/release.md')
    expect(release).toMatch(/credential/i)
    expect(release).toMatch(/revoke|revoked|revocation/i)
    expect(release).toMatch(/No Git history rewrite|No history rewrite/i)
  })

  it('states the node trust, privacy, and local-activity limits', () => {
    const security = read('docs/security.md')
    expect(security).toMatch(/malicious node can lie/i)
    expect(security).toMatch(/no chain identifier/i)
    expect(security).toMatch(/analytics/i)
    const guide = read('docs/user-guide.md')
    expect(guide).toMatch(/not a complete chain history/i)
    expect(guide).toMatch(/No confirmations reported/i)
  })
})
