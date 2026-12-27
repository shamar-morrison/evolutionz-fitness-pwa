// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchMemberEventsMock } = vi.hoisted(() => ({ fetchMemberEventsMock: vi.fn() }))

vi.mock('@/lib/member-events', async () => ({
  ...(await vi.importActual<typeof import('@/lib/member-events')>('@/lib/member-events')),
  fetchMemberEvents: fetchMemberEventsMock,
}))

import { CheckInHistory } from '@/components/check-in-history'
import { queryKeys } from '@/lib/query-keys'

describe('CheckInHistory', () => {
  let container: HTMLDivElement
  let queryClient: QueryClient
  let root: Root

  beforeEach(async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    fetchMemberEventsMock.mockReset()
    fetchMemberEventsMock.mockResolvedValue({ events: [], totalMatches: 0 })
    queryClient.setQueryData(queryKeys.members.events('member-1', 1), 'older page')
    queryClient.setQueryData(queryKeys.members.events('member-2', 0), 'other member')

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <CheckInHistory memberId="member-1" />
        </QueryClientProvider>,
      )
    })
    await vi.waitFor(() => expect(getRefreshButton().disabled).toBe(false))
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    queryClient.clear()
    container.remove()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  function getRefreshButton() {
    return [...container.querySelectorAll('button')].find(
      ({ textContent }) => textContent?.trim() === 'Refresh',
    ) as HTMLButtonElement
  }

  it('loads the open page again on request and marks the other pages out of date', async () => {
    let finish!: (value: unknown) => void
    fetchMemberEventsMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))

    await act(async () => {
      getRefreshButton().click()
    })

    expect(fetchMemberEventsMock).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(getRefreshButton().disabled).toBe(true))
    expect(
      queryClient.getQueryState(queryKeys.members.events('member-1', 1))?.isInvalidated,
    ).toBe(true)
    expect(
      queryClient.getQueryState(queryKeys.members.events('member-2', 0))?.isInvalidated,
    ).toBe(false)

    await act(async () => {
      finish({
        events: [{ time: '2026-04-09T07:15:00-05:00', status: 'success', minor: 1, cardNo: null }],
        totalMatches: 1,
      })
    })
    await vi.waitFor(() => expect(container.textContent).toContain('9 Apr 2026, 07:15 am'))
    expect(getRefreshButton().disabled).toBe(false)
  })
})
