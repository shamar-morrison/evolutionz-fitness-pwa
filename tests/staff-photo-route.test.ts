import { afterEach, describe, expect, it, vi } from 'vitest'
import { STAFF_PROFILE_SELECT } from '@/lib/staff'
import { resetServerAuthMocks } from '@/tests/support/server-auth'

const { getSupabaseAdminClientMock } = vi.hoisted(() => ({
  getSupabaseAdminClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase-admin', () => ({
  getSupabaseAdminClient: getSupabaseAdminClientMock,
}))

vi.mock('@/lib/server-auth', async () => {
  const mod = await import('@/tests/support/server-auth')

  return {
    requireAuthenticatedUser: mod.requireAuthenticatedUserMock,
    requireAdminUser: mod.requireAdminUserMock,
  }
})

import { DELETE, POST } from '@/app/api/staff/[id]/photo/route'

type QueryResult<T> = {
  data: T | null
  error: { message: string } | null
}

function buildProfileRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'staff-1',
    name: 'Admin User',
    email: 'admin@evolutionzfitness.com',
    role: 'admin',
    titles: ['Owner'],
    isSuspended: false,
    phone: null,
    gender: null,
    remark: null,
    specialties: [],
    photoUrl: null,
    archivedAt: null,
    created_at: '2026-04-03T00:00:00.000Z',
    ...overrides,
  }
}

function createStaffPhotoAdminClient({
  profileReads = [buildProfileRow()],
  updateResult = {
    data: { id: 'staff-1' },
    error: null,
  } satisfies QueryResult<{ id: string }>,
  uploadResult = {
    data: { path: 'staff-1.jpg' },
    error: null,
  },
  removeResult = {
    data: [],
    error: null,
  },
}: {
  profileReads?: Array<Record<string, unknown> | null>
  updateResult?: QueryResult<{ id: string }> | Promise<QueryResult<{ id: string }>>
  uploadResult?: {
    data: { path?: string } | null
    error: { message: string } | null
  }
  removeResult?: {
    data: unknown
    error: { message: string } | null
  }
} = {}) {
  const uploadCalls: Array<{
    path: string
    contentType: string
    body: ArrayBuffer
  }> = []
  const removeCalls: string[][] = []
  const updateValues: Array<{ photo_url: string | null }> = []
  let profileReadIndex = 0

  return {
    client: {
      from(table: string) {
        expect(table).toBe('profiles')

        return {
          select(columns: string) {
            expect(columns).toBe(STAFF_PROFILE_SELECT)

            return {
              eq(column: string, value: string) {
                expect(column).toBe('id')
                expect(value).toBe('staff-1')

                return {
                  maybeSingle() {
                    const nextProfile =
                      profileReads[Math.min(profileReadIndex, profileReads.length - 1)] ?? null
                    profileReadIndex += 1

                    return Promise.resolve({
                      data: nextProfile,
                      error: null,
                    })
                  },
                }
              },
            }
          },
          update(values: { photo_url: string | null }) {
            updateValues.push(values)

            return {
              eq(column: string, value: string) {
                expect(column).toBe('id')
                expect(value).toBe('staff-1')

                return {
                  select(columns: string) {
                    expect(columns).toBe('id')

                    return {
                      maybeSingle() {
                        return Promise.resolve(updateResult)
                      },
                    }
                  },
                }
              },
            }
          },
        }
      },
      storage: {
        from(bucket: string) {
          expect(bucket).toBe('staff-photos')

          return {
            upload(path: string, body: ArrayBuffer, options: { contentType: string }) {
              uploadCalls.push({
                path,
                body,
                contentType: options.contentType,
              })

              return Promise.resolve(uploadResult)
            },
            remove(paths: string[]) {
              removeCalls.push(paths)
              return Promise.resolve(removeResult)
            },
          }
        },
      },
    },
    uploadCalls,
    removeCalls,
    updateValues,
  }
}

function postPhoto(client: ReturnType<typeof createStaffPhotoAdminClient>['client']) {
  getSupabaseAdminClientMock.mockReturnValue(client)
  const formData = new FormData()
  formData.append('photo', new File(['photo-bytes'], 'photo.jpg', { type: 'image/jpeg' }))

  return POST(
    new Request('http://localhost/api/staff/staff-1/photo', { method: 'POST', body: formData }),
    { params: Promise.resolve({ id: 'staff-1' }) },
  )
}

describe('/api/staff/[id]/photo', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    getSupabaseAdminClientMock.mockReset()
    resetServerAuthMocks()
  })

  it('persists and returns the exact key used for the upload', async () => {
    const { client, uploadCalls, updateValues, removeCalls } = createStaffPhotoAdminClient()
    // Make a separately generated timestamp distinguishable even within one millisecond.
    let now = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => ++now)

    const response = await postPhoto(client)

    expect(response.status).toBe(200)
    expect(uploadCalls).toHaveLength(1)
    const newKey = uploadCalls[0].path
    expect(newKey).toMatch(/^staff-1-\d+\.jpg$/)
    expect(uploadCalls[0]?.contentType).toBe('image/jpeg')
    expect(updateValues).toEqual([{ photo_url: newKey }])
    expect(removeCalls).toEqual([])

    await expect(response.json()).resolves.toEqual({ ok: true, photo_url: newKey })
  })

  it('deletes the previous photo only after the profile update succeeds', async () => {
    let confirmUpdate!: () => void
    const { client, uploadCalls, updateValues, removeCalls } = createStaffPhotoAdminClient({
      profileReads: [buildProfileRow({ photoUrl: 'staff-1-old.jpg' })],
      updateResult: new Promise<QueryResult<{ id: string }>>((resolve) => {
        confirmUpdate = () => resolve({ data: { id: 'staff-1' }, error: null })
      }),
    })
    const pendingResponse = postPhoto(client)
    await vi.waitFor(() => expect(updateValues).toHaveLength(1))
    expect(uploadCalls).toHaveLength(1)
    const newKey = uploadCalls[0].path
    expect(newKey).toMatch(/^staff-1-\d+\.jpg$/)
    expect(updateValues).toEqual([{ photo_url: newKey }])
    expect(removeCalls).toEqual([])

    confirmUpdate()
    const response = await pendingResponse
    expect(response.status).toBe(200)
    expect(removeCalls).toEqual([['staff-1-old.jpg']])
    await expect(response.json()).resolves.toEqual({ ok: true, photo_url: newKey })
  })

  it('does not update the profile or delete any file when the upload fails', async () => {
    const { client, uploadCalls, updateValues, removeCalls } = createStaffPhotoAdminClient({
      profileReads: [buildProfileRow({ photoUrl: 'staff-1-old.jpg' })],
      uploadResult: { data: null, error: { message: 'Upload failed.' } },
    })

    const response = await postPhoto(client)

    expect(response.status).toBe(500)
    expect(uploadCalls).toHaveLength(1)
    expect(updateValues).toEqual([])
    expect(removeCalls).toEqual([])
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Failed to upload staff photo: Upload failed.',
    })
  })

  it('returns 200 with the replacement key even when deleting the previous photo fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { client, uploadCalls, updateValues, removeCalls } = createStaffPhotoAdminClient({
      profileReads: [buildProfileRow({ photoUrl: 'staff-1-old.jpg' })],
      removeResult: { data: null, error: { message: 'Delete failed.' } },
    })

    const response = await postPhoto(client)

    expect(response.status).toBe(200)
    const newKey = uploadCalls[0].path
    expect(updateValues).toEqual([{ photo_url: newKey }])
    expect(removeCalls).toEqual([['staff-1-old.jpg']])
    await expect(response.json()).resolves.toEqual({ ok: true, photo_url: newKey })
  })

  it('cleans up only the new file and returns 404 when the update returns no row', async () => {
    const { client, uploadCalls, updateValues, removeCalls } = createStaffPhotoAdminClient({
      profileReads: [buildProfileRow({ photoUrl: 'staff-1-old.jpg' })],
      updateResult: { data: null, error: null },
    })

    const response = await postPhoto(client)

    expect(response.status).toBe(404)
    const newKey = uploadCalls[0].path
    expect(newKey).not.toBe('staff-1-old.jpg')
    expect(updateValues).toEqual([{ photo_url: newKey }])
    expect(removeCalls).toEqual([[newKey]])
    await expect(response.json()).resolves.toEqual({ ok: false, error: 'Staff profile not found.' })
  })

  it('cleans up the uploaded file when the profile update fails', async () => {
    const { client, removeCalls } = createStaffPhotoAdminClient({
      updateResult: {
        data: null,
        error: {
          message: 'Update failed.',
        },
      },
    })
    const formData = new FormData()

    formData.append('photo', new File(['photo-bytes'], 'photo.jpg', { type: 'image/jpeg' }))
    getSupabaseAdminClientMock.mockReturnValue(client)

    const response = await POST(
      new Request('http://localhost/api/staff/staff-1/photo', {
        method: 'POST',
        body: formData,
      }),
      {
        params: Promise.resolve({ id: 'staff-1' }),
      },
    )

    expect(response.status).toBe(500)
    expect(removeCalls).toHaveLength(1)
    expect(removeCalls[0]).toHaveLength(1)
    expect(removeCalls[0]?.[0]).toMatch(/^staff-1-\d+\.jpg$/)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Failed to update staff profile staff-1: Update failed.',
    })
  })

  it('deletes the stored photo and clears the profile field', async () => {
    const { client, removeCalls, updateValues } = createStaffPhotoAdminClient({
      profileReads: [
        buildProfileRow({
          photoUrl: 'staff-1.jpg',
        }),
      ],
    })
    getSupabaseAdminClientMock.mockReturnValue(client)

    const response = await DELETE(
      new Request('http://localhost/api/staff/staff-1/photo', {
        method: 'DELETE',
      }),
      {
        params: Promise.resolve({ id: 'staff-1' }),
      },
    )

    expect(response.status).toBe(200)
    expect(removeCalls).toEqual([['staff-1.jpg']])
    expect(updateValues).toEqual([{ photo_url: null }])
    await expect(response.json()).resolves.toEqual({
      ok: true,
    })
  })

  it('returns an error when deleting a photo from a profile with no photo', async () => {
    const { client, removeCalls, updateValues } = createStaffPhotoAdminClient({
      profileReads: [
        buildProfileRow({
          photoUrl: null,
        }),
      ],
    })
    getSupabaseAdminClientMock.mockReturnValue(client)

    const response = await DELETE(
      new Request('http://localhost/api/staff/staff-1/photo', {
        method: 'DELETE',
      }),
      {
        params: Promise.resolve({ id: 'staff-1' }),
      },
    )

    expect(response.status).toBe(400)
    expect(removeCalls).toEqual([])
    expect(updateValues).toEqual([])
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Staff photo not found.',
    })
  })

  it('returns 409 when mutating an archived staff photo', async () => {
    const { client, uploadCalls, removeCalls, updateValues } = createStaffPhotoAdminClient({
      profileReads: [
        buildProfileRow({
          photoUrl: 'staff-1.jpg',
          archivedAt: '2026-04-07T18:00:00.000Z',
        }),
      ],
    })
    const formData = new FormData()

    formData.append('photo', new File(['photo-bytes'], 'photo.jpg', { type: 'image/jpeg' }))
    getSupabaseAdminClientMock.mockReturnValue(client)

    const response = await POST(
      new Request('http://localhost/api/staff/staff-1/photo', {
        method: 'POST',
        body: formData,
      }),
      {
        params: Promise.resolve({ id: 'staff-1' }),
      },
    )

    expect(response.status).toBe(409)
    expect(uploadCalls).toEqual([])
    expect(removeCalls).toEqual([])
    expect(updateValues).toEqual([])
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Archived staff accounts are read-only.',
    })
  })
})
