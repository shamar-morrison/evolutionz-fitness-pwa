// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/query-keys'
import { expectNoOverlappingInvalidations } from '@/tests/support/query-invalidation'

const {
  invalidateQueriesMock,
  reviewRescheduleRequestMock,
  reviewSessionUpdateRequestMock,
  toastMock,
  useRescheduleRequestsMock,
  useSessionUpdateRequestsMock,
} = vi.hoisted(() => ({
  invalidateQueriesMock: vi.fn().mockResolvedValue(undefined),
  reviewRescheduleRequestMock: vi.fn(),
  reviewSessionUpdateRequestMock: vi.fn(),
  toastMock: vi.fn(),
  useRescheduleRequestsMock: vi.fn(),
  useSessionUpdateRequestsMock: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesMock,
  }),
}))

vi.mock('@/hooks/use-pt-scheduling', () => ({
  useRescheduleRequests: useRescheduleRequestsMock,
  useSessionUpdateRequests: useSessionUpdateRequestsMock,
}))

vi.mock('@/hooks/use-toast', () => ({
  toast: toastMock,
}))

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({
    profile: {
      id: 'admin-1',
      name: 'Admin User',
      role: 'admin',
      titles: ['Owner'],
    },
  }),
}))

vi.mock('@/lib/pt-scheduling', async () => {
  const actual = await vi.importActual<typeof import('@/lib/pt-scheduling')>('@/lib/pt-scheduling')

  return {
    ...actual,
    reviewRescheduleRequest: reviewRescheduleRequestMock,
    reviewSessionUpdateRequest: reviewSessionUpdateRequestMock,
  }
})

vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    loading = false,
    type = 'button',
    ...props
  }: React.ComponentProps<'button'> & { loading?: boolean }) => (
    <button data-loading={loading ? 'true' : 'false'} type={type} {...props}>
      {children}
    </button>
  ),
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({
    children,
    open = true,
  }: {
    children: React.ReactNode
    open?: boolean
  }) => (open ? <div>{children}</div> : null),
  DialogContent: ({
    children,
    isLoading = false,
  }: React.ComponentProps<'div'> & { isLoading?: boolean }) => (
    <div data-is-loading={isLoading ? 'true' : 'false'}>{children}</div>
  ),
  DialogDescription: ({ children }: React.ComponentProps<'p'>) => <p>{children}</p>,
  DialogFooter: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DialogHeader: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DialogTitle: ({ children }: React.ComponentProps<'h2'>) => <h2>{children}</h2>,
}))

import { PendingApprovalsPageContent } from '@/components/pending-approvals-page-content'



function getButton(container: HTMLDivElement, label: string) {
  const button = Array.from(container.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label,
  )

  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`${label} button not found.`)
  }

  return button
}

describe('PendingApprovalsPageContent loading wiring', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    useRescheduleRequestsMock.mockReturnValue({
      requests: [
        {
          id: 'reschedule-1',
          sessionId: 'session-1',
          trainerId: 'trainer-1',
          trainerName: 'Jordan Trainer',
          requestedById: 'trainer-1',
          requestedByName: 'Jordan Trainer',
          memberId: 'member-1',
          memberName: 'Client One',
          sessionScheduledAt: '2026-04-10T10:00:00.000Z',
          proposedAt: '2026-04-11T10:00:00.000Z',
          note: 'Client asked for a later time.',
          reviewNote: null,
          status: 'pending',
          reviewedById: null,
          reviewedByName: null,
          reviewedAt: null,
          createdAt: '2026-04-09T10:00:00.000Z',
          updatedAt: '2026-04-09T10:00:00.000Z',
        },
      ],
      isLoading: false,
      error: null,
    })
    useSessionUpdateRequestsMock.mockReturnValue({
      requests: [
        {
          id: 'update-1',
          trainerName: 'Jordan Trainer',
          requestedByName: 'Jordan Trainer',
          memberName: 'Client One',
          sessionScheduledAt: '2026-04-10T10:00:00.000Z',
          requestedStatus: 'completed',
          note: 'Client completed the workout.',
          status: 'pending',
        },
      ],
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
    vi.useRealTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
    vi.clearAllMocks()
  })

  it.each([
    ['Approve', { status: 'approved', proposedAt: '2026-04-11T05:00', reviewNote: null }],
    ['Deny', { status: 'denied', proposedAt: undefined, reviewNote: null }],
  ])('saves the decision when a reschedule request is reviewed with %s', async (label, decision) => {
    // Approving is blocked once the proposed time has passed.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-04-09T12:00:00.000Z') })
    reviewRescheduleRequestMock.mockResolvedValue(undefined)

    await act(async () => {
      root.render(<PendingApprovalsPageContent view="reschedule-requests" />)
    })

    await act(async () => {
      getButton(container, 'Review').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    await act(async () => {
      getButton(container, label).dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(reviewRescheduleRequestMock).toHaveBeenCalledExactlyOnceWith('reschedule-1', decision)
  })

  it('invalidates archived notifications after an approval review archives matching requests', async () => {
    reviewSessionUpdateRequestMock.mockResolvedValue(undefined)

    await act(async () => {
      root.render(<PendingApprovalsPageContent view="session-updates" />)
    })

    await act(async () => {
      getButton(container, 'Review').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const approveButton = getButton(container, 'Approve')

    await act(async () => {
      approveButton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(reviewSessionUpdateRequestMock).toHaveBeenCalledExactlyOnceWith(
      'update-1',
      expect.objectContaining({ status: 'approved' }),
    )
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: queryKeys.notifications.all('admin-1'),
    })
    await expectNoOverlappingInvalidations(invalidateQueriesMock)
  })
})
