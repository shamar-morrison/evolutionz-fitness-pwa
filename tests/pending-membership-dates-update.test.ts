import { describe, expect, it } from 'vitest'
import {
  type PendingMembershipDatesClient,
  readMembersWithPendingMembershipDatesUpdate,
} from '@/lib/pending-membership-dates-update'

type EditRequestRow = {
  member_id: string
  status: string
  proposed_start_date: string | null
  proposed_start_time: string | null
  proposed_duration: string | null
  proposed_name?: string | null
}

type ExtensionRequestRow = {
  member_id: string
  status: string
}

type MemberRow = {
  id: string
  begin_time: string | null
  end_time: string | null
}

type QueryCall = {
  table: string
  columns: string
  status?: string
  memberIds?: string[]
  memberRowIds?: string[]
}

const CURRENT_MEMBER: MemberRow = {
  id: 'member-1',
  begin_time: '2026-04-01T00:00:00',
  end_time: '2026-04-28T23:59:59',
}

function createEditRequest(overrides: Partial<EditRequestRow> = {}): EditRequestRow {
  return {
    member_id: overrides.member_id ?? 'member-1',
    status: overrides.status ?? 'pending',
    proposed_start_date:
      overrides.proposed_start_date !== undefined ? overrides.proposed_start_date : null,
    proposed_start_time:
      overrides.proposed_start_time !== undefined ? overrides.proposed_start_time : null,
    proposed_duration:
      overrides.proposed_duration !== undefined ? overrides.proposed_duration : null,
    ...(overrides.proposed_name !== undefined ? { proposed_name: overrides.proposed_name } : {}),
  }
}

function createExtensionRequest(
  overrides: Partial<ExtensionRequestRow> = {},
): ExtensionRequestRow {
  return {
    member_id: overrides.member_id ?? 'member-1',
    status: overrides.status ?? 'pending',
  }
}

function createPendingDatesClient({
  editRequests = [],
  extensionRequests = [],
  members = [CURRENT_MEMBER],
}: {
  editRequests?: EditRequestRow[]
  extensionRequests?: ExtensionRequestRow[]
  members?: MemberRow[]
} = {}) {
  const calls: QueryCall[] = []

  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          return {
            eq(column: string, value: string) {
              return {
                in(inColumn: string, values: string[]) {
                  calls.push({
                    table,
                    columns,
                    status: column === 'status' ? value : undefined,
                    memberIds: inColumn === 'member_id' ? values : undefined,
                  })

                  if (table === 'member_edit_requests') {
                    return Promise.resolve({
                      data: editRequests.filter(
                        (request) =>
                          request.status === value && values.includes(request.member_id),
                      ),
                      error: null,
                    })
                  }

                  if (table === 'member_extension_requests') {
                    return Promise.resolve({
                      data: extensionRequests.filter(
                        (request) =>
                          request.status === value && values.includes(request.member_id),
                      ),
                      error: null,
                    })
                  }

                  throw new Error(`Unexpected table with status filter: ${table}`)
                },
              }
            },
            in(inColumn: string, values: string[]) {
              calls.push({
                table,
                columns,
                memberRowIds: inColumn === 'id' ? values : undefined,
              })

              if (table !== 'members') {
                throw new Error(`Unexpected table with member id filter: ${table}`)
              }

              return Promise.resolve({
                data: members.filter((member) => values.includes(member.id)),
                error: null,
              })
            },
          }
        },
      }
    },
  } as unknown as PendingMembershipDatesClient

  return { client, calls }
}

describe('readMembersWithPendingMembershipDatesUpdate', () => {
  it('flags a pending edit request that changes the access window', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          proposed_start_date: '2026-05-01',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(['member-1']),
    )
  })

  it('flags a pending edit request that changes only the duration', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          proposed_duration: '2 Months',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(['member-1']),
    )
  })

  it('flags a pending extension request', async () => {
    const { client } = createPendingDatesClient({
      extensionRequests: [createExtensionRequest()],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(['member-1']),
    )
  })

  it('does not flag a profile-only edit request with null dates', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          proposed_name: 'Jane Doe',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(),
    )
  })

  it('does not flag a profile-only edit request whose date columns match the current window', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          proposed_start_date: '2026-04-01',
          proposed_start_time: '00:00:00',
          proposed_duration: '1 Month',
          proposed_name: 'Jane Doe',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(),
    )
  })

  it('does not flag non-pending requests', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          status: 'approved',
          proposed_start_date: '2026-05-01',
        }),
      ],
      extensionRequests: [
        createExtensionRequest({
          status: 'approved',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(),
    )
  })

  it('does not flag pending requests for a different member', async () => {
    const { client } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          member_id: 'member-2',
          proposed_start_date: '2026-05-01',
        }),
      ],
      extensionRequests: [
        createExtensionRequest({
          member_id: 'member-2',
        }),
      ],
    })

    await expect(readMembersWithPendingMembershipDatesUpdate(client, ['member-1'])).resolves.toEqual(
      new Set(),
    )
  })

  it('batches the lookups and deduplicates member ids', async () => {
    const { client, calls } = createPendingDatesClient({
      editRequests: [
        createEditRequest({
          member_id: 'member-1',
          proposed_start_date: '2026-05-01',
        }),
        createEditRequest({
          member_id: 'member-2',
          proposed_name: 'Mark Lee',
        }),
      ],
      extensionRequests: [createExtensionRequest({ member_id: 'member-2' })],
    })

    await expect(
      readMembersWithPendingMembershipDatesUpdate(client, [
        'member-1',
        'member-1',
        'member-2',
      ]),
    ).resolves.toEqual(new Set(['member-1', 'member-2']))

    const editCall = calls.find((call) => call.table === 'member_edit_requests')
    const extensionCall = calls.find((call) => call.table === 'member_extension_requests')
    const membersCall = calls.find((call) => call.table === 'members')

    expect(editCall?.status).toBe('pending')
    expect(editCall?.memberIds).toEqual(['member-1', 'member-2'])
    expect(extensionCall?.status).toBe('pending')
    expect(extensionCall?.memberIds).toEqual(['member-1', 'member-2'])
    expect(membersCall?.memberRowIds).toEqual(['member-1'])
    expect(calls).toHaveLength(3)
  })
})
