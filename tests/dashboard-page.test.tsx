// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { currentRoleState, useDashboardStatsMock, usePermissionsMock } = vi.hoisted(() => ({
  currentRoleState: { role: 'admin' as 'admin' | 'staff' },
  useDashboardStatsMock: vi.fn(),
  usePermissionsMock: vi.fn(),
}))

const dashboardStatsData = {
  activeMembers: 12,
  activeMembersLastMonth: 10,
  totalExpiredMembers: 3,
  expiringSoon: 4,
  signedUpThisMonth: 5,
  signupsByMonth: [
    { month: '2025-11', count: 0 },
    { month: '2025-12', count: 1 },
    { month: '2026-01', count: 2 },
    { month: '2026-02', count: 3 },
    { month: '2026-03', count: 4 },
    { month: '2026-04', count: 5 },
  ],
  expiredThisMonth: 2,
  expiredThisMonthLastMonth: 1,
}

vi.mock('@/components/role-guard', () => ({
  RoleGuard: ({
    role,
    children,
    fallback = null,
  }: {
    role: 'admin' | 'staff'
    children: React.ReactNode
    fallback?: React.ReactNode
  }) => (role === 'admin' && currentRoleState.role !== 'admin' ? <>{fallback}</> : <>{children}</>),
}))

vi.mock('@/components/authenticated-home-redirect', () => ({
  AuthenticatedHomeRedirect: () => <div>redirect:home</div>,
}))

vi.mock('@/hooks/use-dashboard-stats', () => ({
  useDashboardStats: useDashboardStatsMock,
}))

vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: usePermissionsMock,
}))

vi.mock('@/components/dashboard-member-panels', () => ({
  ExpiringThisWeekCard: () => <div>Expiring This Week</div>,
  RecentlyAddedMembersCard: () => <div>Recently Added Members</div>,
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <div data-testid="tooltip-root">{children}</div>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-content">{children}</div>
  ),
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-trigger">{children}</div>
  ),
}))

vi.mock('@/components/dashboard-signups-chart-card', () => ({
  DashboardSignupsChartCard: ({
    currentMonthCount,
    href,
  }: {
    currentMonthCount: number
    href: string
  }) => <a href={href}>{`Member Signups (Last 6 Months)|${currentMonthCount} this month`}</a>,
}))

import DashboardPage from '@/app/(app)/dashboard/page'

describe('DashboardPage', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    currentRoleState.role = 'admin'
    usePermissionsMock.mockReturnValue({
      can: (permission: string) => permission === 'members.create',
    })
    useDashboardStatsMock.mockReturnValue({
      data: dashboardStatsData,
      isLoading: false,
      error: null,
    })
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

  it('redirects staff users to their authenticated home', async () => {
    currentRoleState.role = 'staff'

    await act(async () => {
      root.render(<DashboardPage />)
    })

    expect(container.textContent).toContain('redirect:home')
    expect(container.textContent).not.toContain('Dashboard')
  })
})
