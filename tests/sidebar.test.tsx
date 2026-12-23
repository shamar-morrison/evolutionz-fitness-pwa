// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingApprovalCounts } from '@/types'

const {
  authState,
  pathnameState,
  pushMock,
  refreshMock,
  signOutMock,
  usePendingApprovalCountsMock,
} = vi.hoisted(() => ({
  authState: {
    user: { id: 'user-1', email: 'admin@evolutionzfitness.com' },
    profile: {
      id: 'user-1',
      email: 'admin@evolutionzfitness.com',
      name: 'Admin User',
      role: 'admin' as 'admin' | 'staff',
      titles: ['Owner'],
    },
    role: 'admin' as 'admin' | 'staff',
    loading: false,
  },
  pathnameState: {
    value: '/pending-approvals/session-updates',
  },
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  signOutMock: vi.fn().mockResolvedValue({ error: null }),
  usePendingApprovalCountsMock: vi.fn(),
}))

const EMPTY_PENDING_APPROVAL_COUNTS: PendingApprovalCounts = {
  member_approval_requests: 0,
  member_edit_requests: 0,
  member_payment_requests: 0,
  member_extension_requests: 0,
  member_pause_requests: 0,
  member_pause_resume_requests: 0,
  class_registration_edit_requests: 0,
  class_registration_removal_requests: 0,
  pt_reschedule_requests: 0,
  pt_session_update_requests: 0,
}

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    onClick,
    prefetch,
    ...props
  }: React.ComponentProps<'a'> & { href: string; prefetch?: boolean | null }) => (
    <a
      href={href}
      data-prefetch={String(prefetch)}
      onClick={(event) => {
        event.preventDefault()
        onClick?.(event)
      }}
      {...props}
    >
      {children}
    </a>
  ),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameState.value,
}))

vi.mock('@/hooks/use-progress-router', () => ({
  useProgressRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}))

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => authState,
}))

vi.mock('@/hooks/use-pending-approval-counts', () => ({
  usePendingApprovalCounts: usePendingApprovalCountsMock,
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signOut: signOutMock,
    },
  }),
}))

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onClick,
    disabled,
  }: React.ComponentProps<'button'>) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  DropdownMenuLabel: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
}))

import { AppSidebar } from '@/components/app-sidebar'
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  })
}

function setAuthState({
  id,
  email,
  name,
  role,
  titles,
}: {
  id: string
  email: string
  name: string
  role: 'admin' | 'staff'
  titles: string[]
}) {
  authState.user = { id, email }
  authState.profile = {
    id,
    email,
    name,
    role,
    titles,
  }
  authState.role = role
  authState.loading = false
}

describe('Sidebar', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    signOutMock.mockResolvedValue({ error: null })
    setAuthState({
      id: 'user-1',
      email: 'admin@evolutionzfitness.com',
      name: 'Admin User',
      role: 'admin',
      titles: ['Owner'],
    })
    pathnameState.value = '/pending-approvals/session-updates'
    setViewport(1024)
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: window.innerWidth < 768,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    usePendingApprovalCountsMock.mockReturnValue({
      counts: EMPTY_PENDING_APPROVAL_COUNTS,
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

  async function clickButtonByLabel(label: string) {
    const button = Array.from(document.body.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.replace(/\s+/gu, ' ').trim() === label,
    )

    if (!(button instanceof HTMLButtonElement)) {
      throw new Error(`${label} button not found.`)
    }

    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('shows the trainer-only navigation for staff users', async () => {
    pathnameState.value = '/trainer/schedule'
    setAuthState({
      id: 'trainer-1',
      email: 'trainer@evolutionzfitness.com',
      name: 'Jordan Trainer',
      role: 'staff',
      titles: ['Trainer'],
    })

    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    expect(container.textContent).toContain('My Schedule')
    expect(container.textContent).toContain('My Clients')
    expect(container.textContent).toContain('My Requests')
    expect(container.textContent).toContain('Classes')
    expect(container.textContent).toContain('Trainer')
    expect(container.textContent).toContain('Log out')
    expect(container.textContent).not.toContain('Members')
    expect(container.textContent).not.toContain('Cards')
    expect(container.textContent).not.toContain('Door History')
    expect(container.textContent).not.toContain('Unlock Door')
    expect(container.textContent).not.toContain('Reports')
    expect(container.textContent).not.toContain('Notifications')
    expect(container.textContent).not.toContain('Settings')
    expect(container.textContent).not.toContain('Dashboard')

    const links = Array.from(container.querySelectorAll('a')).map((link) => link.getAttribute('href'))

    expect(links).toContain('/trainer/schedule')
    expect(links).toContain('/trainer/clients')
    expect(links).toContain('/trainer/requests')
    expect(links).toContain('/classes')
    expect(links).not.toContain('/members')
    expect(usePendingApprovalCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    )
  })

  it('shows only accessible staff links for administrative assistants', async () => {
    pathnameState.value = '/members'
    setAuthState({
      id: 'assistant-1',
      email: 'assistant@evolutionzfitness.com',
      name: 'Admin Assistant',
      role: 'staff',
      titles: ['Administrative Assistant'],
    })

    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    expect(container.textContent).toContain('Members')
    expect(container.textContent).toContain('Classes')
    expect(container.textContent).toContain('Send Email')
    expect(container.textContent).toContain('Door History')
    expect(container.textContent).toContain('Schedule')
    expect(container.textContent).toContain('Front desk workspace')
    expect(container.textContent).not.toContain('Cards')
    expect(container.textContent).not.toContain('My Schedule')
    expect(container.textContent).not.toContain('My Clients')
    expect(container.textContent).not.toContain('My Requests')
    expect(container.textContent).toContain('Unlock Door')
    expect(container.textContent).not.toContain('Reports')
    expect(container.textContent).not.toContain('Notifications')
    expect(container.textContent).not.toContain('Settings')

    const links = Array.from(container.querySelectorAll('a')).map((link) => link.getAttribute('href'))

    expect(links).toContain('/members')
    expect(links).toContain('/classes')
    expect(links).toContain('/email')
    expect(links).toContain('/door-history')
    expect(links).toContain('/schedule')
    expect(links).not.toContain('/trainer/clients')
    expect(links).not.toContain('/trainer/requests')
    expect(usePendingApprovalCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    )
  })

  it('shows the medical workspace navigation for medical staff', async () => {
    pathnameState.value = '/medical'
    setAuthState({
      id: 'medical-1',
      email: 'medical@evolutionzfitness.com',
      name: 'Morgan Medical',
      role: 'staff',
      titles: ['Medical/Consultant'],
    })

    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    expect(container.textContent).toContain('My Clients')
    expect(container.textContent).toContain('Medical workspace')
    expect(container.textContent).not.toContain('My Schedule')
    expect(container.textContent).not.toContain('Members')
    expect(container.textContent).not.toContain('Classes')

    const links = Array.from(container.querySelectorAll('a')).map((link) => link.getAttribute('href'))

    expect(links).toContain('/medical')
    expect(links).not.toContain('/trainer/schedule')
    expect(links).not.toContain('/members')
    expect(usePendingApprovalCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    )
  })

  it('does not enable pending approval counts for staff users with admin-like titles', async () => {
    pathnameState.value = '/members'
    setAuthState({
      id: 'owner-staff-1',
      email: 'owner-staff@evolutionzfitness.com',
      name: 'Owner Staff',
      role: 'staff',
      titles: ['Owner', 'Trainer'],
    })

    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    expect(container.textContent).not.toContain('Notifications')
    expect(container.textContent).not.toContain('Member Requests')
    expect(usePendingApprovalCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    )
  })

  it('shows the admin navigation and caps the pending approvals badge at 9+', async () => {
    pathnameState.value = '/pending-approvals/session-updates'
    setAuthState({
      id: 'user-1',
      email: 'admin@evolutionzfitness.com',
      name: 'Admin User',
      role: 'admin',
      titles: ['Owner'],
    })
    usePendingApprovalCountsMock.mockReturnValue({
      counts: {
        member_approval_requests: 3,
        member_edit_requests: 2,
        member_payment_requests: 4,
        member_extension_requests: 6,
        member_pause_requests: 7,
        member_pause_resume_requests: 1,
        class_registration_edit_requests: 8,
        class_registration_removal_requests: 2,
        pt_reschedule_requests: 11,
        pt_session_update_requests: 5,
      },
      isLoading: false,
      error: null,
    })

    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    expect(container.textContent).toContain('Dashboard')
    expect(container.textContent).toContain('Medical')
    expect(container.textContent).toContain('Cards')
    expect(container.textContent).toContain('Send Email')
    expect(container.textContent).toContain('Classes')
    expect(container.textContent).toContain('Reports')
    expect(container.textContent).toContain('PT Trainer Payments')
    expect(container.textContent).toContain('Group Class Payments')
    expect(container.textContent).toContain('Member Reports')
    expect(container.textContent).toContain('Revenue Reports')
    expect(container.textContent).toContain('Notifications')
    expect(container.textContent).toContain('Member Requests')
    expect(container.textContent).toContain('Edit Requests')
    expect(container.textContent).toContain('Payment Requests')
    expect(container.textContent).toContain('Extension Requests')
    expect(container.textContent).toContain('Pause Requests')
    expect(container.textContent).toContain('Reschedule Requests')
    expect(container.textContent).toContain('Session Updates')
    expect(container.textContent).toContain('Door History')
    expect(container.textContent).toContain('Settings')
    expect(container.textContent).toContain('Unlock Door')
    expect(container.textContent).toContain('Log out')

    const links = Array.from(container.querySelectorAll('a')).map((link) => link.getAttribute('href'))

    expect(links).toContain('/medical')
    expect(links).toContain('/cards')

    const badges = Array.from(container.querySelectorAll('[data-sidebar="menu-badge"]')).map(
      (badge) => badge.textContent?.trim(),
    )

    expect(badges).toContain('9+')
    expect(badges).toContain('3')
    expect(badges).toContain('2')
    expect(badges).toContain('4')
    expect(badges).toContain('6')
    expect(badges).toContain('8')
    expect(badges).toContain('5')
    expect(usePendingApprovalCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true }),
    )
  })

  it('does not prefetch navigation links, since each prefetch triggers an auth and profile lookup', async () => {
    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    const links = Array.from(container.querySelectorAll('a[href]'))

    expect(links).toHaveLength(22)
    expect(links.filter((link) => link.getAttribute('data-prefetch') !== 'false')).toEqual([])
  })

  it('navigates to settings from the footer user menu for admins', async () => {
    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    await clickButtonByLabel('Settings')

    expect(pushMock).toHaveBeenCalledWith('/settings')
  })

  it('signs out from the footer user menu', async () => {
    await act(async () => {
      root.render(
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    await clickButtonByLabel('Log out')

    expect(signOutMock).toHaveBeenCalledTimes(1)
    expect(pushMock).toHaveBeenCalledWith('/login')
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('closes the mobile sidebar after clicking a navigation link', async () => {
    pathnameState.value = '/dashboard'
    setAuthState({
      id: 'user-1',
      email: 'admin@evolutionzfitness.com',
      name: 'Admin User',
      role: 'admin',
      titles: ['Owner'],
    })
    setViewport(390)

    await act(async () => {
      root.render(
        <SidebarProvider>
          <SidebarTrigger />
          <AppSidebar />
        </SidebarProvider>,
      )
    })

    const trigger = container.querySelector('[data-sidebar="trigger"]')

    if (!(trigger instanceof HTMLButtonElement)) {
      throw new Error('Sidebar trigger not found.')
    }

    await act(async () => {
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    })

    expect(document.body.querySelector('[data-mobile="true"]')).not.toBeNull()

    const dashboardLink = document.body.querySelector('[data-mobile="true"] a[href="/dashboard"]')

    if (!(dashboardLink instanceof HTMLAnchorElement)) {
      throw new Error('Mobile dashboard link not found.')
    }

    await act(async () => {
      dashboardLink.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      )
    })

    expect(document.body.querySelector('[data-mobile="true"]')).toBeNull()
  })
})
