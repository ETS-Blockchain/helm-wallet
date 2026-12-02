import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/differential/**/*.test.ts'],
    maxWorkers: 1,
    restoreMocks: true,
    clearMocks: true,
  },
})
