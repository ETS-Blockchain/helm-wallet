import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function run(command, args, root) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
  })
}

function envChecksum(root) {
  return createHash('sha256').update(readFileSync(resolve(root, '.env'))).digest('hex')
}

export function checkEnv(root = defaultRoot) {
  const envPath = resolve(root, '.env')
  if (!existsSync(envPath)) {
    throw new Error('.env must exist locally; copy .env.example when it is absent')
  }

  const ignored = run('git', ['check-ignore', '--no-index', '.env'], root)
  if (ignored.status !== 0) {
    throw new Error('.env is not protected by .gitignore')
  }

  const tracked = run('git', ['ls-files', '--error-unmatch', '.env'], root)
  if (tracked.status === 0) {
    throw new Error('.env must not be tracked by Git')
  }

  const before = envChecksum(root)
  const setup = run('sh', ['-c', 'test -f .env || cp .env.example .env'], root)
  if (setup.status !== 0) {
    throw new Error('non-destructive environment setup failed')
  }
  const after = envChecksum(root)
  if (before !== after) {
    throw new Error('environment setup changed existing .env content')
  }

  const exampleTracked = run('git', ['ls-files', '--error-unmatch', '.env.example'], root)
  if (exampleTracked.status !== 0) {
    throw new Error('.env.example must remain tracked')
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : ''
if (import.meta.url === invokedPath) {
  checkEnv()
  console.log('Environment checks passed: local file preserved, ignored, and untracked')
}
