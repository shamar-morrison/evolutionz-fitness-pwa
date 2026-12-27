import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchMemberTypes } from '@/lib/member-types'

describe('fetchMemberTypes', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('skips the browser cache so a refetch after saving a rate returns the new rate', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, memberTypes: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchMemberTypes()).resolves.toEqual([])
    expect(fetchMock).toHaveBeenCalledWith('/api/settings/member-types', {
      method: 'GET',
      cache: 'no-store',
    })
  })
})
