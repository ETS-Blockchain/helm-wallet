import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx,mjs}'],
    exclude: [
      'tests/differential/**',
      'tests/integration/**',
      'tests/docker/**',
      'tests/e2e/**',
      'node_modules/**',
      'dist/**',
    ],
    restoreMocks: true,
    clearMocks: true,
  },
})
