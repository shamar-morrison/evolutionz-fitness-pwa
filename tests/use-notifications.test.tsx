// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  createClientMock,
  invalidateQueriesMock,
  removeChannelMock,
  subscribeMock,
  useQueryMock,
} = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  invalidateQueriesMock: vi.fn().mockResolvedValue(undefined),
  removeChannelMock: vi.fn().mockResolvedValue(undefined),
  subscribeMock: vi.fn(),
  useQueryMock: vi.fn(),
}))

type NotificationRealtimeRow = {
  type?: string | null
  archived_at?: string | null
}

type NotificationInsertPayload = {
  new: NotificationRealtimeRow | null
}

type NotificationUpdatePayload = {
  old: NotificationRealtimeRow | null
  new: NotificationRealtimeRow | null
}

let insertCallback: ((payload: NotificationInsertPayload) => void) | null = null
let updateCallback: ((payload: NotificationUpdatePayload) => void) | null = null
let subscribedChannel: { topic: string } | null = null

vi.mock('@tanstack/react-query', () => ({
  useQuery: useQueryMock,
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesMock,
  }),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: createClientMock,
}))

import { queryKeys } from '@/lib/query-keys'
import { useNotifications } from '@/hooks/use-notifications'
import { expectNoOverlappingInvalidations } from '@/tests/support/query-invalidation'

function TestComponent() {
  useNotifications('user-1')

  return null
}

async function renderComponent(root: Root) {
  await act(async () => {
    root.render(<TestComponent />)
  })
}

async function emitInsert(payload: NotificationInsertPayload) {
  if (!insertCallback) {
    throw new Error('Insert callback was not registered.')
  }

  await act(async () => {
    insertCallback?.(payload)
  })
}

async function emitUpdate(payload: NotificationUpdatePayload) {
  if (!updateCallback) {
    throw new Error('Update callback was not registered.')
  }

  await act(async () => {
    updateCallback?.(payload)
  })
}

function expectNotificationListInvalidation() {
  expect(invalidateQueriesMock).toHaveBeenCalledWith({
    queryKey: ['notifications', 'user-1'],
  })
}

// The list key is a prefix of the unread count and archived keys, so refreshing them separately
// would fetch them twice.
function expectNoDuplicateNotificationInvalidation() {
  const notificationKeys = invalidateQueriesMock.mock.calls
    .map(([filters]) => filters.queryKey as string[])
    .filter(([scope]) => scope === 'notifications')

  expect(notificationKeys).toEqual([queryKeys.notifications.all('user-1')])
  expect(queryKeys.notifications.unreadCount('user-1').slice(0, 2)).toEqual(notificationKeys[0])
  expect(queryKeys.notifications.archived('user-1').slice(0, 2)).toEqual(notificationKeys[0])
}

describe('useNotifications', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    insertCallback = null
    updateCallback = null
    subscribedChannel = { topic: 'notifications:user-1' }
    useQueryMock.mockReset()
    useQueryMock
      .mockReturnValueOnce({
        data: [],
        error: null,
      })
      .mockReturnValueOnce({
        data: 0,
        error: null,
      })
    invalidateQueriesMock.mockClear()
    removeChannelMock.mockClear()
    subscribeMock.mockReset()
    subscribeMock.mockImplementation(() => subscribedChannel)
    createClientMock.mockReset()
    const channelMock = {
      on: vi.fn(),
      subscribe: subscribeMock,
    }
    channelMock.on.mockImplementation(
      (
        _event: string,
        filter: Record<string, string>,
        callback: ((payload: NotificationInsertPayload) => void) | ((payload: NotificationUpdatePayload) => void),
      ) => {
        if (filter.event === 'INSERT') {
          insertCallback = callback as (payload: NotificationInsertPayload) => void
        }

        if (filter.event === 'UPDATE') {
          updateCallback = callback as (payload: NotificationUpdatePayload) => void
        }

        return channelMock
      },
    )
    createClientMock.mockReturnValue({
      channel: vi.fn(() => channelMock),
      removeChannel: removeChannelMock,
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

  it('invalidates member edit request queries when a member edit notification arrives', async () => {
    await renderComponent(root)
    await emitInsert({
      new: {
        type: 'member_edit_request',
      },
    })

    expectNotificationListInvalidation()
    expectNoDuplicateNotificationInvalidation()
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: ['memberEditRequests'],
    })
  })

  it('invalidates member approval request queries when a member create notification arrives', async () => {
    await renderComponent(root)
    await emitInsert({
      new: {
        type: 'member_create_request',
      },
    })

    expectNotificationListInvalidation()
    expectNoDuplicateNotificationInvalidation()
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: ['memberApprovalRequests'],
    })
  })

  it('invalidates member payment request queries when a member payment notification arrives', async () => {
    await renderComponent(root)
    await emitInsert({
      new: {
        type: 'member_payment_request',
      },
    })

    expectNotificationListInvalidation()
    expectNoDuplicateNotificationInvalidation()
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: ['memberPaymentRequests'],
    })
  })

  it('invalidates member extension request queries when a member extension notification arrives', async () => {
    await renderComponent(root)
    await emitInsert({
      new: {
        type: 'member_extension_request',
      },
    })

    expectNotificationListInvalidation()
    expectNoDuplicateNotificationInvalidation()
    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: ['memberExtensionRequests'],
    })
  })

  it.each([
    {
      notificationType: 'member_create_request',
      expectedAllKey: ['memberApprovalRequests'],
    },
    {
      notificationType: 'member_edit_request',
      expectedAllKey: ['memberEditRequests'],
    },
    {
      notificationType: 'member_payment_request',
      expectedAllKey: ['memberPaymentRequests'],
    },
    {
      notificationType: 'member_extension_request',
      expectedAllKey: ['memberExtensionRequests'],
    },
    {
      notificationType: 'reschedule_request',
      expectedAllKey: ['reschedule-requests'],
    },
    {
      notificationType: 'status_change_request',
      expectedAllKey: ['session-update-requests'],
    },
  ])(
    'invalidates the correct pending queries when an archived $notificationType notification update arrives',
    async ({ notificationType, expectedAllKey }) => {
      await renderComponent(root)

      await emitUpdate({
        old: {
          type: notificationType,
          archived_at: null,
        },
        new: {
          type: notificationType,
          archived_at: '2026-04-13T12:00:00.000Z',
        },
      })

      expectNotificationListInvalidation()
      expectNoDuplicateNotificationInvalidation()
      expect(invalidateQueriesMock).toHaveBeenCalledWith({
        queryKey: expectedAllKey,
      })
      await expectNoOverlappingInvalidations(invalidateQueriesMock)
    },
  )

  it.each([
    'member_create_request',
    'member_edit_request',
    'member_payment_request',
    'member_extension_request',
    'member_pause_request',
    'class_registration_edit_request',
    'class_registration_removal_request',
    'reschedule_request',
    'reschedule_approved',
    'status_change_request',
    'status_change_approved',
  ])('refreshes each list once when a %s notification arrives', async (type) => {
    await renderComponent(root)
    await emitInsert({ new: { type } })

    await expectNoOverlappingInvalidations(invalidateQueriesMock)
  })

  it.each([
    ['reschedule_approved', ['reschedule-requests', 'mine', 'user-1']],
    ['status_change_approved', ['session-update-requests', 'mine', 'user-1']],
  ])('refreshes the requester’s own list when a %s notification arrives', async (type, queryKey) => {
    await renderComponent(root)
    await emitInsert({ new: { type } })

    expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey })
  })

  it('does not invalidate queries when a notification update does not archive the row', async () => {
    await renderComponent(root)

    await emitUpdate({
      old: {
        type: 'member_create_request',
        archived_at: null,
      },
      new: {
        type: 'member_create_request',
        archived_at: null,
      },
    })

    expect(invalidateQueriesMock).not.toHaveBeenCalled()
  })
})
