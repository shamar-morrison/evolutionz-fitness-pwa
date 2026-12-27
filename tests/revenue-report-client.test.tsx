// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  calendarSelectionState,
  pathnameState,
  pushMock,
  replaceMock,
  useCardFeeRevenueReportMock,
  toastMock,
  useMembershipRevenueReportMock,
  useOverallRevenueReportMock,
  usePtRevenueReportMock,
} = vi.hoisted(() => ({
  calendarSelectionState: { value: new Date(2026, 3, 1, 12, 0, 0, 0) },
  pathnameState: { value: '/reports/revenue' },
  pushMock: vi.fn(),
  replaceMock: vi.fn(),
  useCardFeeRevenueReportMock: vi.fn(),
  toastMock: vi.fn(),
  useMembershipRevenueReportMock: vi.fn(),
  useOverallRevenueReportMock: vi.fn(),
  usePtRevenueReportMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameState.value,
  useSearchParams: () => new URLSearchParams(window.location.search),
}))

vi.mock('@/hooks/use-progress-router', () => ({
  useProgressRouter: () => ({
    push: pushMock,
    replace: replaceMock,
  }),
}))

vi.mock('@/hooks/use-revenue-reports', () => ({
  useCardFeeRevenueReport: useCardFeeRevenueReportMock,
  useMembershipRevenueReport: useMembershipRevenueReportMock,
  usePtRevenueReport: usePtRevenueReportMock,
  useOverallRevenueReport: useOverallRevenueReportMock,
}))

vi.mock('@/hooks/use-toast', () => ({
  toast: toastMock,
}))

vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/components/ui/calendar', () => ({
  Calendar: ({
    onSelect,
    'data-testid': dataTestId,
  }: {
    onSelect?: (date: Date) => void
    'data-testid'?: string
  }) => (
    <button
      type="button"
      data-testid={dataTestId}
      onClick={() => onSelect?.(calendarSelectionState.value)}
    >
      Mock calendar selection
    </button>
  ),
}))

vi.mock('@/lib/revenue-reports', async () => {
  const actual = await vi.importActual<typeof import('@/lib/revenue-reports')>('@/lib/revenue-reports')

  return {
    ...actual,
    getRevenueDateRangeForPeriod: (period: string) => {
      switch (period) {
        case 'today':
          return { from: '2026-04-10', to: '2026-04-10' }
        case 'this-week':
          return { from: '2026-04-05', to: '2026-04-11' }
        case 'this-month':
          return { from: '2026-04-01', to: '2026-04-30' }
        case 'this-year':
          return { from: '2026-01-01', to: '2026-12-31' }
        case 'custom':
          return { from: '', to: '' }
        default:
          return { from: '2026-04-01', to: '2026-04-30' }
      }
    },
  }
})

import { RevenueReportClient } from '@/app/(app)/reports/revenue/revenue-report-client'

function getDateTrigger(container: HTMLDivElement, id: string) {
  const trigger = container.querySelector(`#${id}`)

  if (!(trigger instanceof HTMLButtonElement)) {
    throw new Error(`${id} trigger not found.`)
  }

  return trigger
}

async function selectCalendarDate(container: HTMLDivElement, id: string, value: Date) {
  const trigger = getDateTrigger(container, id)
  const calendarButton = container.querySelector(`[data-testid="${id}-calendar"]`)

  if (!(calendarButton instanceof HTMLButtonElement)) {
    throw new Error(`${id} calendar select button not found.`)
  }

  calendarSelectionState.value = value

  await act(async () => {
    trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    calendarButton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

async function clickButton(container: HTMLDivElement, label: string) {
  const button = Array.from(container.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.replace(/\s+/gu, ' ').trim() === label,
  )

  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`${label} button not found.`)
  }

  await act(async () => {
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    button.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('RevenueReportClient', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    window.history.replaceState({}, '', '/reports/revenue')
    pathnameState.value = '/reports/revenue'
    pushMock.mockReset()
    replaceMock.mockReset()
    toastMock.mockReset()
    useMembershipRevenueReportMock.mockImplementation(() => ({
      report: null,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }))
    useCardFeeRevenueReportMock.mockImplementation(() => ({
      report: null,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }))
    usePtRevenueReportMock.mockImplementation(() => ({
      report: null,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }))
    useOverallRevenueReportMock.mockImplementation(() => ({
      report: null,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }))
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
    useCardFeeRevenueReportMock.mockReset()
    useMembershipRevenueReportMock.mockReset()
    usePtRevenueReportMock.mockReset()
    useOverallRevenueReportMock.mockReset()
  })

  it('validates reversed custom ranges before applying the report filters', async () => {
    await act(async () => {
      root.render(<RevenueReportClient />)
    })

    await clickButton(container, 'Custom Range')

    await selectCalendarDate(container, 'revenue-report-from-date', new Date(2026, 3, 12, 12, 0, 0, 0))
    await selectCalendarDate(container, 'revenue-report-to-date', new Date(2026, 3, 10, 12, 0, 0, 0))
    await clickButton(container, 'Apply')

    expect(toastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Invalid date range',
      }),
    )
    expect(useMembershipRevenueReportMock).toHaveBeenLastCalledWith(
      '',
      '',
      expect.objectContaining({ enabled: false }),
    )
    expect(useCardFeeRevenueReportMock).toHaveBeenLastCalledWith(
      '',
      '',
      expect.objectContaining({ enabled: false }),
    )
  })
})
