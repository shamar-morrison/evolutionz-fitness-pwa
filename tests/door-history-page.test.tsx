// @vitest-environment jsdom

import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/query-keys'

const {
  invalidateQueriesMock,
  pushMock,
  refreshDoorHistoryMock,
  refetchMock,
  searchParamsValue,
  toastMock,
  useDoorHistoryMock,
} = vi.hoisted(() => ({
  invalidateQueriesMock: vi.fn().mockResolvedValue(undefined),
  pushMock: vi.fn(),
  refreshDoorHistoryMock: vi.fn().mockResolvedValue(undefined),
  refetchMock: vi.fn(),
  searchParamsValue: {
    value: '',
  },
  toastMock: vi.fn(),
  useDoorHistoryMock: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesMock,
  }),
}))

vi.mock('@/hooks/use-door-history', () => ({
  useDoorHistory: (date: string) => useDoorHistoryMock(date),
}))

vi.mock('@/lib/door-history', () => ({
  getDoorHistoryTodayDateValue: () => '2026-04-15',
  formatDoorHistoryEventTime: (value: string) => `formatted:${value}`,
  formatDoorHistoryFetchedAt: (value: string | null) => (value ? `fetched:${value}` : 'Not recorded'),
  refreshDoorHistory: refreshDoorHistoryMock,
  sortDoorHistoryEvents: (events: Array<{ time: string }>) =>
    [...events].sort((leftEvent, rightEvent) => Date.parse(rightEvent.time) - Date.parse(leftEvent.time)),
}))

vi.mock('@/components/role-guard', () => ({
  RoleGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/components/ui/select', async () => {
  const React = await vi.importActual<typeof import('react')>('react')
  const SelectContext = React.createContext<
    | {
        value?: string
        onValueChange?: (value: string) => void
      }
    | undefined
  >(undefined)

  return {
    Select: ({
      children,
      onValueChange,
      value,
    }: {
      children: React.ReactNode
      onValueChange?: (value: string) => void
      value?: string
    }) => (
      <SelectContext.Provider value={{ value, onValueChange }}>
        {children}
      </SelectContext.Provider>
    ),
    SelectContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
    SelectItem: ({
      children,
      value,
    }: {
      children: React.ReactNode
      value: string
    }) => {
      const context = React.useContext(SelectContext)

      return (
        <button
          type="button"
          data-select-item-value={value}
          onClick={() => context?.onValueChange?.(value)}
        >
          {children}
        </button>
      )
    },
    SelectTrigger: ({ children, id, className }: React.ComponentProps<'button'>) => (
      <button id={id} type="button" className={className}>
        {children}
      </button>
    ),
    SelectValue: ({ placeholder }: { placeholder?: string }) => {
      const context = React.useContext(SelectContext)
      const labels: Record<string, string> = {
        all: 'All',
        denied: 'Denied',
        granted: 'Granted',
      }

      return <span>{labels[context?.value ?? ''] ?? placeholder}</span>
    },
  }
})

vi.mock('@/components/ui/calendar', () => ({
  Calendar: ({ onSelect }: { onSelect?: (date: Date) => void }) => (
    <button
      type="button"
      data-testid="door-history-calendar-select"
      onClick={() => onSelect?.(new Date(2026, 3, 14, 12, 0, 0, 0))}
    >
      Select April 14
    </button>
  ),
}))

vi.mock('@/components/authenticated-home-redirect', () => ({
  AuthenticatedHomeRedirect: () => <div>redirecting</div>,
}))

vi.mock('@/components/ui/switch', () => ({
  Switch: ({
    checked,
    id,
    onCheckedChange,
  }: {
    checked?: boolean
    id?: string
    onCheckedChange?: (checked: boolean) => void
  }) => (
    <button
      id={id}
      type="button"
      aria-pressed={checked ? 'true' : 'false'}
      onClick={() => onCheckedChange?.(!checked)}
    >
      {checked ? 'On' : 'Off'}
    </button>
  ),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/door-history',
  useSearchParams: () => new URLSearchParams(searchParamsValue.value),
}))

vi.mock('@/hooks/use-progress-router', () => ({
  useProgressRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
  }),
}))

vi.mock('@/hooks/use-toast', () => ({
  toast: toastMock,
}))

import DoorHistoryPage from '@/app/(app)/door-history/page'

function syncSearchParamsFromLocation() {
  searchParamsValue.value = window.location.search.replace(/^\?/u, '')
}

function buildEvent(index: number) {
  return {
    cardNo: `0102857${String(index).padStart(3, '0')}`,
    cardCode: null,
    memberId: `member-${index}`,
    memberName: `Member ${index}`,
    time: `2026-04-15T00:${String(index).padStart(2, '0')}:00-05:00`,
    accessGranted: index % 2 === 0,
    doorName: null,
    eventType: index % 2 === 0 ? 'Access granted' : 'Access denied',
  }
}

describe('DoorHistoryPage', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    searchParamsValue.value = ''
    window.history.replaceState({}, '', '/door-history')
    useDoorHistoryMock.mockImplementation((date: string) => ({
      data: {
        ok: true,
        events: [],
        fetchedAt: null,
        totalMatches: 0,
        cacheDate: date,
      },
      isLoading: false,
      error: null,
      refetch: refetchMock,
    }))
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })

    container.remove()
    document.body.innerHTML = ''
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
    vi.clearAllMocks()
  })

  async function renderPage() {
    await act(async () => {
      root.render(<DoorHistoryPage />)
    })
  }

  it('reloads data for the newly selected date', async () => {
    await renderPage()

    const dateTrigger = container.querySelector('#door-history-date')
    const calendarSelectButton = container.querySelector('[data-testid="door-history-calendar-select"]')

    if (!(dateTrigger instanceof HTMLButtonElement)) {
      throw new Error('Door history date trigger was not rendered.')
    }

    if (!(calendarSelectButton instanceof HTMLButtonElement)) {
      throw new Error('Door history calendar select button was not rendered.')
    }

    expect(dateTrigger.textContent).toContain('Apr. 15, 2026')

    await act(async () => {
      calendarSelectButton.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
    })

    syncSearchParamsFromLocation()
    await renderPage()

    expect(useDoorHistoryMock).toHaveBeenLastCalledWith('2026-04-14')
  })

  it('refreshes the selected date and invalidates only that query key', async () => {
    const events = [buildEvent(1)]

    useDoorHistoryMock.mockImplementation((date: string) => ({
      data: {
        ok: true,
        events,
        fetchedAt: '2026-04-15T12:34:56.000Z',
        totalMatches: events.length,
        cacheDate: date,
      },
      isLoading: false,
      error: null,
      refetch: refetchMock,
    }))

    await renderPage()

    const refreshButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Refresh'),
    )

    if (!(refreshButton instanceof HTMLButtonElement)) {
      throw new Error('Refresh button not found.')
    }

    await act(async () => {
      refreshButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(refreshDoorHistoryMock).toHaveBeenCalledWith('2026-04-15')
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: queryKeys.doorHistory.byDate('2026-04-15'),
    })
  })
})
