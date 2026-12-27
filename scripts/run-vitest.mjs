import { spawnSync } from 'node:child_process'
import { getPriority, setPriority } from 'node:os'

const forwardedArgs = process.argv.slice(2).filter((arg) => arg !== '--watchman=false')
const hasExplicitMode = forwardedArgs.some((arg) =>
  ['--run', '--watch', '--ui'].includes(arg),
)
const vitestArgs = hasExplicitMode ? forwardedArgs : ['--run', ...forwardedArgs]

// Vitest inherits this, so other apps get the processor first.
if (getPriority() < 10) setPriority(10)

const result = spawnSync('pnpm', ['exec', 'vitest', ...vitestArgs], {
  stdio: 'inherit',
})

process.exit(result.status ?? 1)
