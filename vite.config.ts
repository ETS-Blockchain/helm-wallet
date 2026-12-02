import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const DEFAULT_DEV_API_TARGET = 'http://127.0.0.1:8080'

function firstValue(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim()
    if (trimmed !== undefined && trimmed.length > 0) {
      return trimmed
    }
  }
  return undefined
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget =
    firstValue(
      process.env.HELM_DEV_API_TARGET,
      env.HELM_DEV_API_TARGET,
      env.VITE_HELM_DEV_API_TARGET,
    ) ?? DEFAULT_DEV_API_TARGET

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
        },
      },
    },
  }
})
