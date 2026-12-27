// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: createClientMock,
}))

import { AuthProvider as AppAuthProvider, useAuth } from '@/contexts/auth-context'
import { RoleGuard } from '@/components/role-guard'
import { STAFF_PROFILE_SELECT } from '@/lib/staff'
import type { Profile } from '@/types'

let queryClient: QueryClient

function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AppAuthProvider>{children}</AppAuthProvider>
    </QueryClientProvider>
  )
}

type SessionUser = {
  id: string
  email: string
}

type SessionLike = {
  user: SessionUser
} | null

function createProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: overrides.id ?? 'user-1',
    name: overrides.name ?? 'Kevin Morrison',
    email: overrides.email ?? 'kevin@evolutionzfitness.com',
    role: overrides.role ?? 'admin',
    titles: overrides.titles ?? ['Owner'],
    isSuspended: overrides.isSuspended ?? false,
    phone: overrides.phone ?? null,
    gender: overrides.gender ?? null,
    remark: overrides.remark ?? null,
    specialties: overrides.specialties ?? [],
    photoUrl: overrides.photoUrl ?? null,
    archivedAt: overrides.archivedAt ?? null,
    created_at: overrides.created_at ?? '2026-04-03T00:00:00.000Z',
  }
}

function createSupabaseBrowserClient({
  session = null,
  profiles = [],
}: {
  session?: SessionLike
  profiles?: Profile[]
} = {}) {
  let activeSession = session
  let authCallback: ((event: string, nextSession: SessionLike) => void | Promise<void>) | null = null
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]))

  const client = {
    auth: {
      onAuthStateChange: vi.fn((callback) => {
        authCallback = callback
        void Promise.resolve().then(() => authCallback?.('INITIAL_SESSION', activeSession))

        return {
          data: {
            subscription: {
              unsubscribe: vi.fn(() => {
                if (authCallback === callback) {
                  authCallback = null
                }
              }),
            },
          },
        }
      }),
    },
    from: vi.fn((table: string) => {
      expect(table).toBe('profiles')

      return {
        select: vi.fn((columns: string) => {
          expect(columns).toBe(STAFF_PROFILE_SELECT)

          return {
            eq: vi.fn((column: string, value: string) => {
              expect(column).toBe('id')

              return {
                maybeSingle: vi.fn().mockResolvedValue({
                  data: profileMap.get(value) ?? null,
                  error: null,
                }),
              }
            }),
          }
        }),
      }
    }),
  }

  return {
    client,
    async emitAuthStateChange(event: string, nextSession: SessionLike) {
      activeSession = nextSession
      await authCallback?.(event, nextSession)
    },
  }
}

function AuthHarness() {
  const { user, profile, role, loading } = useAuth()

  return (
    <>
      <output data-testid="auth-state">
        {JSON.stringify({
          userId: user?.id ?? null,
          email: user?.email ?? null,
          name: profile?.name ?? null,
          titles: profile?.titles ?? [],
          phone: profile?.phone ?? null,
          gender: profile?.gender ?? null,
          remark: profile?.remark ?? null,
          photoUrl: profile?.photoUrl ?? null,
          role,
          loading,
        })}
      </output>
      <RoleGuard role="admin" fallback={<span data-testid="role-guard">hidden</span>}>
        <span data-testid="role-guard">visible</span>
      </RoleGuard>
      <RoleGuard
        permission="door.unlock"
        fallback={<span data-testid="permission-guard">hidden</span>}
      >
        <span data-testid="permission-guard">visible</span>
      </RoleGuard>
    </>
  )
}

function readAuthState(container: HTMLDivElement) {
  const output = container.querySelector('[data-testid="auth-state"]')

  if (!(output instanceof HTMLOutputElement)) {
    throw new Error('Auth state output not found.')
  }

  return JSON.parse(output.textContent ?? '{}') as {
    userId: string | null
    email: string | null
    name: string | null
    titles: string[]
    phone: string | null
    gender: Profile['gender'] | null
    remark: string | null
    photoUrl: string | null
    role: Profile['role'] | null
    loading: boolean
  }
}

async function flushAsyncWork() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function readGuardText(
  container: HTMLDivElement,
  testId: 'role-guard' | 'permission-guard',
) {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null
}

describe('AuthProvider', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient()
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })

    queryClient.clear()
    container.remove()
    document.body.innerHTML = ''
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
    vi.restoreAllMocks()
  })

  it('loads the active session profile and exposes role and permission guards', async () => {
    const adminProfile = createProfile()
    const supabase = createSupabaseBrowserClient({
      session: {
        user: {
          id: adminProfile.id,
          email: adminProfile.email,
        },
      },
      profiles: [adminProfile],
    })

    createClientMock.mockReturnValue(supabase.client)

    await act(async () => {
      root.render(
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>,
      )
    })

    await flushAsyncWork()

    expect(readAuthState(container)).toEqual({
      userId: 'user-1',
      email: 'kevin@evolutionzfitness.com',
      name: 'Kevin Morrison',
      titles: ['Owner'],
      phone: null,
      gender: null,
      remark: null,
      photoUrl: null,
      role: 'admin',
      loading: false,
    })
    expect(supabase.client.from).toHaveBeenCalledTimes(1)
    expect(readGuardText(container, 'role-guard')).toBe('visible')
    expect(readGuardText(container, 'permission-guard')).toBe('visible')
  })

  it('keeps role and permission guards in sync when auth state changes', async () => {
    const administrativeAssistantProfile = createProfile({
      id: 'user-2',
      name: 'Front Desk',
      email: 'staff@evolutionzfitness.com',
      role: 'staff',
      titles: ['Administrative Assistant'],
    })
    const adminProfile = createProfile()
    const supabase = createSupabaseBrowserClient({
      session: {
        user: {
          id: administrativeAssistantProfile.id,
          email: administrativeAssistantProfile.email,
        },
      },
      profiles: [administrativeAssistantProfile, adminProfile],
    })

    createClientMock.mockReturnValue(supabase.client)

    await act(async () => {
      root.render(
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>,
      )
    })

    await flushAsyncWork()

    expect(readAuthState(container)).toMatchObject({
      userId: 'user-2',
      role: 'staff',
      loading: false,
    })
    expect(readGuardText(container, 'role-guard')).toBe('hidden')
    expect(readGuardText(container, 'permission-guard')).toBe('visible')

    await act(async () => {
      await supabase.emitAuthStateChange('SIGNED_IN', {
        user: {
          id: adminProfile.id,
          email: adminProfile.email,
        },
      })
    })

    await flushAsyncWork()

    expect(readAuthState(container)).toMatchObject({
      userId: 'user-1',
      role: 'admin',
      loading: false,
    })
    expect(readGuardText(container, 'role-guard')).toBe('visible')
    expect(readGuardText(container, 'permission-guard')).toBe('visible')
    expect(supabase.client.from).toHaveBeenCalledTimes(2)
  })

  it('renders fallback for role and permission guards when a trainer lacks access', async () => {
    const trainerProfile = createProfile({
      id: 'user-3',
      name: 'Jordan Trainer',
      email: 'trainer@evolutionzfitness.com',
      role: 'staff',
      titles: ['Trainer'],
    })
    const supabase = createSupabaseBrowserClient({
      session: {
        user: {
          id: trainerProfile.id,
          email: trainerProfile.email,
        },
      },
      profiles: [trainerProfile],
    })

    createClientMock.mockReturnValue(supabase.client)

    await act(async () => {
      root.render(
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>,
      )
    })

    await flushAsyncWork()

    expect(readAuthState(container)).toMatchObject({
      userId: 'user-3',
      role: 'staff',
      loading: false,
    })
    expect(readGuardText(container, 'role-guard')).toBe('hidden')
    expect(readGuardText(container, 'permission-guard')).toBe('hidden')
  })

  it('does not refetch the profile for repeated auth events from the same user', async () => {
    const adminProfile = createProfile()
    const session = {
      user: {
        id: adminProfile.id,
        email: adminProfile.email,
      },
    }
    const supabase = createSupabaseBrowserClient({
      session,
      profiles: [adminProfile],
    })

    createClientMock.mockReturnValue(supabase.client)

    await act(async () => {
      root.render(
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>,
      )
    })

    await flushAsyncWork()

    expect(supabase.client.from).toHaveBeenCalledTimes(1)

    await act(async () => {
      await supabase.emitAuthStateChange('TOKEN_REFRESHED', session)
    })

    await flushAsyncWork()

    expect(readAuthState(container)).toMatchObject({
      userId: 'user-1',
      role: 'admin',
      loading: false,
    })
    expect(readGuardText(container, 'role-guard')).toBe('visible')
    expect(readGuardText(container, 'permission-guard')).toBe('visible')
    expect(supabase.client.from).toHaveBeenCalledTimes(1)
  })

  describe('saved data on a shared computer', () => {
    const firstUser = createProfile()
    const secondUser = createProfile({ id: 'user-2', email: 'second@evolutionzfitness.com' })
    const createSession = ({ id, email }: Profile) => ({ user: { id, email } })
    let supabase: ReturnType<typeof createSupabaseBrowserClient>
    let closeScreen: () => void

    beforeEach(async () => {
      supabase = createSupabaseBrowserClient({
        session: createSession(firstUser),
        profiles: [firstUser, secondUser],
      })
      createClientMock.mockReturnValue(supabase.client)

      await act(async () => {
        root.render(
          <AuthProvider>
            <AuthHarness />
          </AuthProvider>,
        )
      })
      await flushAsyncWork()

      queryClient.setQueryData(['on-screen'], 'first user')
      queryClient.setQueryData(['earlier-screen'], 'first user')
      closeScreen = new QueryObserver(queryClient, {
        queryKey: ['on-screen'],
        staleTime: Infinity,
      }).subscribe(() => {})
    })

    afterEach(() => closeScreen())

    async function emit(event: string, session: SessionLike) {
      await act(async () => {
        await supabase.emitAuthStateChange(event, session)
      })
      await flushAsyncWork()
    }

    it('is kept while the same person stays signed in', async () => {
      await emit('TOKEN_REFRESHED', createSession(firstUser))

      expect(queryClient.getQueryData(['on-screen'])).toBe('first user')
      expect(queryClient.getQueryData(['earlier-screen'])).toBe('first user')
    })

    it('is dropped on sign out, except for the page being left', async () => {
      await emit('SIGNED_OUT', null)

      expect(queryClient.getQueryData(['on-screen'])).toBe('first user')
      expect(queryClient.getQueryData(['earlier-screen'])).toBeUndefined()
    })

    it.each([
      ['after a sign out', true],
      ['without a sign out, such as from another tab', false],
    ])('is all dropped when someone else signs in %s', async (_case, signsOutFirst) => {
      if (signsOutFirst) {
        await emit('SIGNED_OUT', null)
      }

      await emit('SIGNED_IN', createSession(secondUser))

      expect(queryClient.getQueryCache().getAll()).toEqual([])
    })
  })
})
