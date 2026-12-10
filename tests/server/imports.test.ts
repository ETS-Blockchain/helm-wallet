import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SERVER_DIR = resolve(process.cwd(), 'server')

function serverSources(): string[] {
  return readdirSync(SERVER_DIR, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
    .map((entry) => resolve(entry.parentPath, entry.name))
}

describe('production server imports', () => {
  it('never imports browser source omitted from the runtime image', () => {
    const sources = serverSources()
    expect(sources.length).toBeGreaterThan(0)

    for (const file of sources) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/from\s+['"]([^'"]+)['"]/gu)) {
        const specifier = match[1]!
        expect(
          specifier.startsWith('../src/'),
          `${file.slice(SERVER_DIR.length + 1)} imports browser source ${specifier}`,
        ).toBe(false)
      }
    }
  })

  it('only reaches shared runtime modules the image copies', () => {
    const dockerfile = readFileSync(
      resolve(process.cwd(), 'docker/frontend/Dockerfile'),
      'utf8',
    )
    expect(dockerfile).toMatch(/COPY --from=build \/app\/shared/u)
  })
})
