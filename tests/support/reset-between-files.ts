import { vi } from 'vitest'

// Test files share a process (see vitest.config.ts), so each one starts by
// dropping the modules, mocks and fakes that the file before it left behind.
vi.resetModules()
vi.useRealTimers()
vi.unstubAllGlobals()
vi.unstubAllEnvs()
