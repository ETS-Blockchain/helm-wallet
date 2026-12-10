import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()

export const HELM_V023_COMMIT =
  '6d695d0eb96af84a1e0346c31205b029287e8c47'
const PREVIOUS_COMMITS = [
  '8b73c52b6f42b9fa6ea41b6012f209a6bda60f88',
  '6a1a712be218500a1b06c13e22eef3ec1686ab8c',
  '198fbc25c2b1468e8162271528e00b5453b7714e',
]

const PINNED_FILES = [
  'AGENTS.md',
  '.github/copilot-instructions.md',
  'compose.yaml',
  'docker/helm-node/Dockerfile',
  'docker/frontend/Dockerfile',
  'tests/differential/helm-source.ts',
  'tests/integration/funded-node.ts',
  'tests/docker/images.test.mjs',
  'tests/docker/compose-config.test.mjs',
] as const

function read(path: string): string {
  return readFileSync(resolve(ROOT, path), 'utf8')
}

describe('Helm v0.2.3 pin consistency', () => {
  it.each(PINNED_FILES)('%s names the pinned commit', (path) => {
    expect(read(path)).toContain(HELM_V023_COMMIT)
  })

  it.each(PINNED_FILES)('%s keeps no previous pin', (path) => {
    const contents = read(path)
    for (const commit of PREVIOUS_COMMITS) {
      expect(contents, `${path} still references ${commit}`).not.toContain(
        commit,
      )
    }
  })

  it('uses one commit for the runtime and every test oracle', () => {
    const sources = PINNED_FILES.map(read)
    const discovered = new Set<string>()
    for (const contents of sources) {
      for (const match of contents.matchAll(/\b[0-9a-f]{40}\b/gu)) {
        discovered.add(match[0])
      }
    }
    expect([...discovered]).toEqual([HELM_V023_COMMIT])
  })
})
