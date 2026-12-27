// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() => vi.fn(async () => []))

vi.mock('@/contexts/auth-context', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('@/lib/members', () => ({ fetchMembers: fetchMock, fetchMember: fetchMock }))
vi.mock('@/lib/member-types', () => ({ fetchMemberTypes: fetchMock }))
vi.mock('@/lib/member-events', () => ({
  MEMBER_EVENTS_PAGE_SIZE: 10,
  fetchMemberEvents: fetchMock,
}))
vi.mock('@/lib/card-inventory', () => ({ fetchCardInventory: fetchMock }))
vi.mock('@/lib/dashboard-members', () => ({
  fetchExpiringDashboardMembers: fetchMock,
  fetchRecentDashboardMembers: fetchMock,
}))
vi.mock('@/lib/door-history', async () => ({
  ...(await vi.importActual<typeof import('@/lib/door-history')>('@/lib/door-history')),
  fetchDoorHistory: fetchMock,
}))

import { useCardInventory } from '@/hooks/use-card-inventory'
import { useExpiringDashboardMembers, useRecentDashboardMembers } from '@/hooks/use-dashboard-members'
import { useDoorHistory } from '@/hooks/use-door-history'
import { useMemberEvents } from '@/hooks/useMemberEvents'
import { useMemberTypes } from '@/hooks/use-member-types'
import { useMembers } from '@/hooks/use-members'

const MINUTE_MS = 60 * 1000

describe('data kept after leaving a page', () => {
  let queryClient: QueryClient
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    vi.useFakeTimers()
    queryClient = new QueryClient()
    root = createRoot(document.createElement('div'))
    fetchMock.mockClear()
  })

  afterEach(() => {
    act(() => root.unmount())
    queryClient.clear()
    vi.useRealTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it.each([
    ['members', () => useMembers()],
    ['membership types', () => useMemberTypes()],
    ['recent members', () => useRecentDashboardMembers()],
    ['expiring members', () => useExpiringDashboardMembers()],
    ['door history', () => useDoorHistory('2026-04-09')],
    ['card inventory', () => useCardInventory()],
    ['check-in history', () => useMemberEvents('member-1', 0)],
  ])('reuses %s on return, then drops them after half an hour away', async (_name, useData) => {
    function Page() {
      useData()
      return null
    }

    async function show(isOpen: boolean, forMs: number) {
      await act(async () => {
        root.render(
          <QueryClientProvider client={queryClient}>{isOpen ? <Page /> : null}</QueryClientProvider>,
        )
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(forMs)
      })
    }

    await show(true, 0)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await show(false, 8 * MINUTE_MS)
    await show(true, 0)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await show(false, 31 * MINUTE_MS)
    expect(queryClient.getQueryCache().getAll()).toEqual([])
  })
})
