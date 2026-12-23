import { describe, expect, it } from 'vitest'
import { shouldRetryQuery } from '@/components/query-provider'

describe('shouldRetryQuery', () => {
  it('retries dropped connections twice', () => {
    const error = new TypeError('Failed to fetch')

    expect([0, 1, 2].map((count) => shouldRetryQuery(count, error))).toEqual([true, true, false])
  })

  it('does not retry server errors or timeouts', () => {
    expect(shouldRetryQuery(0, new Error('Failed to load members.'))).toBe(false)
    expect(shouldRetryQuery(0, new DOMException('timed out', 'TimeoutError'))).toBe(false)
  })
})
