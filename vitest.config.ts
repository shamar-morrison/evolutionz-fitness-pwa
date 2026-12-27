import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    clearMocks: true,
    restoreMocks: true,
    // One process per test file, Vitest's default, spent about 90% of each run
    // starting up and reloading the same code, and slowed the computer down.
    // Files share a process instead, and setupFiles resets it between them.
    pool: 'forks',
    poolOptions: { forks: { isolate: false, singleFork: true } },
    setupFiles: ['./tests/support/reset-between-files.ts'],
    projects: [
      {
        extends: true,
        test: { name: 'logic', environment: 'node', include: ['tests/**/*.test.ts'] },
      },
      {
        extends: true,
        test: { name: 'pages', environment: 'jsdom', include: ['tests/**/*.test.tsx'] },
      },
    ],
  },
})
