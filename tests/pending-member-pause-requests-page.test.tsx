// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  invalidateQueries: vi.fn(async () => {}),
  refreshChangedMember: vi.fn(async () => {}),
  reviewMemberPauseRequest: vi.fn(),
  reviewMemberPauseResumeRequest: vi.fn(),
  useMemberPauseRequests: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}))

vi.mock('@/lib/member-cache', () => ({ refreshChangedMember: mocks.refreshChangedMember }))

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ profile: { id: 'admin-1' } }),
}))

vi.mock('@/hooks/use-member-pause-requests', () => ({
  useMemberPauseRequests: mocks.useMemberPauseRequests,
}))

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))

vi.mock('@/lib/member-pause-requests', async () => ({
  ...(await vi.importActual<typeof import('@/lib/member-pause-requests')>(
    '@/lib/member-pause-requests',
  )),
  reviewMemberPauseRequest: mocks.reviewMemberPauseRequest,
  reviewMemberPauseResumeRequest: mocks.reviewMemberPauseResumeRequest,
}))

import { PendingMemberPauseRequestsPage } from '@/components/pending-member-pause-requests-page'
import { expectNoOverlappingInvalidations } from '@/tests/support/query-invalidation'
import type { MemberPauseRequest, MemberPauseResumeRequest } from '@/types'

const reviewFields = {
  status: 'pending',
  requestedBy: 'staff-1',
  requestedByName: 'Front Desk',
  reviewedBy: null,
  reviewedByName: null,
  reviewedAt: null,
  createdAt: '2026-04-09T12:00:00.000Z',
} as const

const pauseRequest: MemberPauseRequest = {
  ...reviewFields,
  id: 'pause-request-1',
  memberId: 'member-1',
  memberName: 'Jane Doe',
  currentEndTime: '2999-01-01T00:00:00.000Z',
  currentStatus: 'Active',
  durationDays: 28,
  plannedResumeDate: '2026-05-07',
}

const resumeRequest: MemberPauseResumeRequest = {
  ...reviewFields,
  id: 'resume-request-1',
  pauseId: 'pause-1',
  memberId: 'member-2',
  memberName: 'John Doe',
  pauseStartDate: '2026-04-01',
  plannedResumeDate: '2026-05-07',
  originalEndTime: '2026-06-01T00:00:00.000Z',
}

describe('PendingMemberPauseRequestsPage', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mocks.reviewMemberPauseRequest.mockResolvedValue({})
    mocks.reviewMemberPauseResumeRequest.mockResolvedValue({})
    mocks.useMemberPauseRequests.mockReturnValue({
      pauseRequests: [pauseRequest],
      earlyResumeRequests: [resumeRequest],
      isLoading: false,
      error: null,
    })

    await act(async () => {
      root.render(<PendingMemberPauseRequestsPage />)
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  // The first of each button belongs to the pause request and the second to the early resume.
  async function click(label: 'Approve' | 'Reject', index: number) {
    const button = [...container.querySelectorAll('button')].filter(
      ({ textContent }) => textContent?.trim() === label,
    )[index]

    await act(async () => {
      button.click()
    })
  }

  it.each([
    ['pause', 0, 'member-1'],
    ['early resume', 1, 'member-2'],
  ])('refreshes the member after approving a %s request', async (_kind, index, memberId) => {
    await click('Approve', index)

    expect(mocks.refreshChangedMember).toHaveBeenCalledTimes(1)
    expect(mocks.refreshChangedMember).toHaveBeenCalledWith(expect.anything(), memberId)
    await expectNoOverlappingInvalidations(mocks.invalidateQueries)
  })

  it.each([
    ['pause', 0, 'member-1'],
    ['early resume', 1, 'member-2'],
  ])('only refreshes the open member after rejecting a %s request', async (_kind, index, memberId) => {
    await click('Reject', index)

    expect(mocks.refreshChangedMember).not.toHaveBeenCalled()
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['members', 'detail', memberId],
    })
    await expectNoOverlappingInvalidations(mocks.invalidateQueries)
  })
})
