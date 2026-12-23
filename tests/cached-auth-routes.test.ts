import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const API_ROOT = join(process.cwd(), 'app/api')

const TOP_LEVEL_FUNCTION = /(?=^(?:export )?(?:async )?function \w+)/mu

// Returns a handler's source together with every function in the same file that it reaches, since a
// local helper can do the writing.
function readReachableSource(handler: string, functions: Map<string, string>) {
  const reachable = new Set([handler])

  for (const source of reachable) {
    for (const [name, body] of functions) {
      if (new RegExp(`\\b${name}\\(`, 'u').test(source)) {
        reachable.add(body)
      }
    }
  }

  return [...reachable].join('\n')
}

function readCachedHandlers() {
  return readdirSync(API_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('route.ts'))
    .flatMap((file) => {
      const chunks = readFileSync(join(API_ROOT, file), 'utf8').split(TOP_LEVEL_FUNCTION)
      const functions = new Map(
        chunks.flatMap((chunk) => {
          const name = /^(?:export )?(?:async )?function (\w+)/u.exec(chunk)?.[1]
          return name ? [[name, chunk] as const] : []
        }),
      )

      return chunks
        .filter((chunk) => chunk.includes('allowCached: true'))
        .map((handler) => ({ file, handler, source: readReachableSource(handler, functions) }))
    })
}

describe('routes using the cached auth check', () => {
  it('are GET handlers that do not write data or create access control jobs', () => {
    const handlers = readCachedHandlers()
    const unsafe = handlers.filter(
      ({ handler, source }) =>
        !handler.startsWith('export async function GET(') ||
        /createAndWaitForAccessControlJob\(|\.(?:insert|update|upsert|delete)\(/u.test(source),
    )

    expect(handlers.length).toBeGreaterThan(0)
    expect(unsafe.map(({ file }) => file)).toEqual([])
  })
})
