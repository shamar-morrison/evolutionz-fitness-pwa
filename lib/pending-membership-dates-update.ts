import {
  buildBeginTimeValue,
  buildEndTimeValue,
  calculateInclusiveEndDate,
  findMatchingMemberDuration,
  getAccessDateInputValue,
  getAccessDateTimeValue,
  getAccessTimeInputValue,
  getMemberDurationValueFromLabel,
} from '@/lib/member-access-time'

type QueryResult<T> = PromiseLike<{
  data: T[] | null
  error: {
    message: string
  } | null
}>

type PendingEditRequestRow = {
  member_id: string
  proposed_start_date: string | null
  proposed_start_time: string | null
  proposed_duration: string | null
}

type PendingExtensionRequestRow = {
  member_id: string
}

type MemberAccessWindowRow = {
  id: string
  begin_time: string | null
  end_time: string | null
}

export type PendingMembershipDatesClient = {
  from(table: 'member_edit_requests'): {
    select(columns: string): {
      eq(column: 'status', value: 'pending'): {
        in(column: 'member_id', values: string[]): QueryResult<PendingEditRequestRow>
      }
    }
  }
  from(table: 'member_extension_requests'): {
    select(columns: string): {
      eq(column: 'status', value: 'pending'): {
        in(column: 'member_id', values: string[]): QueryResult<PendingExtensionRequestRow>
      }
    }
  }
  from(table: 'members'): {
    select(columns: string): {
      in(column: 'id', values: string[]): QueryResult<MemberAccessWindowRow>
    }
  }
}

function normalizeText(value: string | null | undefined) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeMemberIds(memberIds: string[]) {
  return Array.from(
    new Set(memberIds.map((memberId) => normalizeText(memberId)).filter(Boolean)),
  )
}

function hasProposedWindowValues(request: PendingEditRequestRow) {
  return Boolean(
    normalizeText(request.proposed_start_date) ||
      normalizeText(request.proposed_start_time) ||
      normalizeText(request.proposed_duration),
  )
}

export function resolvePendingEditRequestWindow(
  request: PendingEditRequestRow,
  member: Pick<MemberAccessWindowRow, 'begin_time' | 'end_time'>,
): { beginTime: string; endTime: string } | null {
  const startDate =
    normalizeText(request.proposed_start_date) ||
    getAccessDateInputValue(member.begin_time)
  const startTime =
    normalizeText(request.proposed_start_time) ||
    getAccessTimeInputValue(member.begin_time)
  const duration = normalizeText(request.proposed_duration)
    ? getMemberDurationValueFromLabel(request.proposed_duration)
    : findMatchingMemberDuration(member.begin_time, member.end_time)

  if (!startDate || !startTime || !duration) {
    return null
  }

  const endDate = calculateInclusiveEndDate(startDate, duration)

  if (!endDate) {
    return null
  }

  const beginTime = buildBeginTimeValue(startDate, startTime)
  const endTime = buildEndTimeValue(endDate)

  if (!beginTime || !endTime) {
    return null
  }

  return { beginTime, endTime }
}

function editRequestChangesWindow(
  request: PendingEditRequestRow,
  member: MemberAccessWindowRow | undefined,
) {
  if (!hasProposedWindowValues(request)) {
    return false
  }

  if (!member) {
    return true
  }

  const nextWindow = resolvePendingEditRequestWindow(request, member)

  if (!nextWindow) {
    return true
  }

  return (
    getAccessDateTimeValue(member.begin_time) !== nextWindow.beginTime ||
    getAccessDateTimeValue(member.end_time) !== nextWindow.endTime
  )
}

export async function readMembersWithPendingMembershipDatesUpdate(
  supabase: PendingMembershipDatesClient,
  memberIds: string[],
): Promise<Set<string>> {
  const uniqueMemberIds = normalizeMemberIds(memberIds)

  if (uniqueMemberIds.length === 0) {
    return new Set()
  }

  const [editResult, extensionResult] = await Promise.all([
    supabase
      .from('member_edit_requests')
      .select('member_id, proposed_start_date, proposed_start_time, proposed_duration')
      .eq('status', 'pending')
      .in('member_id', uniqueMemberIds),
    supabase
      .from('member_extension_requests')
      .select('member_id')
      .eq('status', 'pending')
      .in('member_id', uniqueMemberIds),
  ])

  if (editResult.error) {
    throw new Error(
      `Failed to read pending member edit requests: ${editResult.error.message}`,
    )
  }

  if (extensionResult.error) {
    throw new Error(
      `Failed to read pending member extension requests: ${extensionResult.error.message}`,
    )
  }

  const requestedMemberIds = new Set(uniqueMemberIds)
  const pendingEditRequests = (editResult.data ?? []).filter(
    (request) =>
      requestedMemberIds.has(request.member_id) && hasProposedWindowValues(request),
  )
  const pendingExtensionRequests = (extensionResult.data ?? []).filter((request) =>
    requestedMemberIds.has(request.member_id),
  )
  const memberIdsWithWindowChanges = normalizeMemberIds(
    pendingEditRequests.map((request) => request.member_id),
  )
  const memberByMemberId = new Map<string, MemberAccessWindowRow>()

  if (memberIdsWithWindowChanges.length > 0) {
    const membersResult = await supabase
      .from('members')
      .select('id, begin_time, end_time')
      .in('id', memberIdsWithWindowChanges)

    if (membersResult.error) {
      throw new Error(
        `Failed to read member access windows for pending requests: ${membersResult.error.message}`,
      )
    }

    for (const member of membersResult.data ?? []) {
      memberByMemberId.set(member.id, member)
    }
  }

  const conflicts = new Set<string>()

  for (const request of pendingEditRequests) {
    if (editRequestChangesWindow(request, memberByMemberId.get(request.member_id))) {
      conflicts.add(request.member_id)
    }
  }

  for (const request of pendingExtensionRequests) {
    conflicts.add(request.member_id)
  }

  return conflicts
}
