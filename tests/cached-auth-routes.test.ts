import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const API_ROOT = join(process.cwd(), 'app/api')

function readHandlers() {
  return readdirSync(API_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('route.ts'))
    .flatMap((file) =>
      readFileSync(join(API_ROOT, file), 'utf8')
        .split(/(?=^export async function )/mu)
        .filter((source) => source.includes('allowCached: true'))
        .map((source) => ({ file, source })),
    )
}

describe('routes using the cached auth check', () => {
  it('are GET handlers that do not write data or create access control jobs', () => {
    const handlers = readHandlers()
    const unsafe = handlers.filter(
      ({ source }) =>
        !source.startsWith('export async function GET(') ||
        /createAndWaitForAccessControlJob|\.(?:insert|update|upsert|delete)\(/u.test(source),
    )

    expect(handlers.length).toBeGreaterThan(0)
    expect(unsafe.map(({ file }) => file)).toEqual([])
  })
})
