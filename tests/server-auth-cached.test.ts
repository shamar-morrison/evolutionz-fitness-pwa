import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClientMock, readStaffProfileMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  readStaffProfileMock: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ createClient: createClientMock }))
vi.mock('@/lib/staff', () => ({ readStaffProfile: readStaffProfileMock }))

import {
  requireAdminUser,
  requireAuthenticatedProfile,
  requireAuthenticatedUser,
} from '@/lib/server-auth'
import { clearStaffProfileCache, STAFF_PROFILE_CACHE_TTL_MS } from '@/lib/staff-profile-cache'

const cached = { allowCached: true }
const admin = { id: 'user-1', role: 'admin', titles: ['Owner'], isSuspended: false }

function statusOf(result: object) {
  return 'response' in result ? (result.response as Response).status : 200
}

describe('server auth with allowCached', () => {
  const getUser = vi.fn()
  const getClaims = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    clearStaffProfileCache()
    getUser.mockReset().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null })
    getClaims
      .mockReset()
      .mockResolvedValue({ data: { claims: { sub: 'user-1', email: 'a@b.c' } }, error: null })
    readStaffProfileMock.mockReset().mockResolvedValue(admin)
    createClientMock.mockReset().mockResolvedValue({ auth: { getUser, getClaims } })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('makes no session call and reads the profile once for repeated requests', async () => {
    const results = [
      await requireAdminUser(cached),
      await requireAuthenticatedProfile(cached),
      await requireAuthenticatedUser(cached),
    ]

    expect(results.map(statusOf)).toEqual([200, 200, 200])
    expect(results[2]).toEqual({ user: { id: 'user-1', email: 'a@b.c' } })
    expect(getUser).not.toHaveBeenCalled()
    expect(readStaffProfileMock).toHaveBeenCalledOnce()
  })

  it('keeps the full check by default, even when a profile is cached', async () => {
    await requireAdminUser(cached)
    readStaffProfileMock.mockResolvedValue({ ...admin, isSuspended: true })

    expect(statusOf(await requireAdminUser())).toBe(403)
    expect(getUser).toHaveBeenCalledOnce()
  })

  it('rejects suspended and archived staff on routes that only need a signed-in user', async () => {
    readStaffProfileMock.mockResolvedValue({ ...admin, isSuspended: true })
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(403)

    readStaffProfileMock.mockResolvedValue(null)
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(403)
  })

  it('applies a suspension or role change after a minute', async () => {
    expect(statusOf(await requireAdminUser(cached))).toBe(200)
    readStaffProfileMock.mockResolvedValue({ ...admin, role: 'staff' })

    vi.advanceTimersByTime(STAFF_PROFILE_CACHE_TTL_MS)
    expect(statusOf(await requireAdminUser(cached))).toBe(403)
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(200)

    readStaffProfileMock.mockResolvedValue({ ...admin, isSuspended: true })
    vi.advanceTimersByTime(STAFF_PROFILE_CACHE_TTL_MS)
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(403)
  })

  it('counts the minute from before a slow profile read', async () => {
    readStaffProfileMock.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(5_000)
      return admin
    })
    await requireAdminUser(cached)
    readStaffProfileMock.mockResolvedValue({ ...admin, isSuspended: true })

    vi.advanceTimersByTime(STAFF_PROFILE_CACHE_TTL_MS - 5_000)
    expect(statusOf(await requireAdminUser(cached))).toBe(403)
  })

  it('lets reinstated staff back in immediately', async () => {
    readStaffProfileMock.mockResolvedValue({ ...admin, isSuspended: true })
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(403)

    readStaffProfileMock.mockResolvedValue(admin)
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(200)
  })

  it('never shares a cached profile between users', async () => {
    await requireAdminUser(cached)
    getClaims.mockResolvedValue({ data: { claims: { sub: 'user-2' } }, error: null })
    readStaffProfileMock.mockResolvedValue({ ...admin, id: 'user-2', role: 'staff' })

    expect(statusOf(await requireAdminUser(cached))).toBe(403)
  })

  it('returns 401 for expired sessions and 503 for outages', async () => {
    getClaims.mockResolvedValue({ data: null, error: null })
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(401)

    getClaims.mockResolvedValue({ data: null, error: { name: 'AuthInvalidJwtError', status: 400 } })
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(401)

    getClaims.mockResolvedValue({ data: null, error: { name: 'AuthRetryableFetchError', status: 0 } })
    expect(statusOf(await requireAuthenticatedUser(cached))).toBe(503)

    getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthApiError', status: 504 } })
    expect(statusOf(await requireAuthenticatedUser())).toBe(503)
  })
})
