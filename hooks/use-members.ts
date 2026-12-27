'use client'

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/auth-context'
import { isMemberInStatusFilter, type MembersListStatusFilter } from '@/lib/member-list-status-filter'
import { refreshNewMember, reloadAllMembers } from '@/lib/member-cache'
import { fetchMember as fetchPersistedMember, fetchMembers as fetchPersistedMembers } from '@/lib/members'
import { matchesMemberSearch } from '@/lib/member-search'
import { KEEP_UNUSED_QUERY_MS, MEMBERS_LIST_STALE_MS } from '@/lib/query-cache-times'
import { queryKeys } from '@/lib/query-keys'
import { createClient } from '@/lib/supabase/client'
import {
  applySessionMemberOverride,
  applySessionMemberOverrides,
  getSessionMemberOverrides,
  subscribeToSessionMemberOverrides,
} from '@/lib/member-session-store'
import type { Member, MemberType } from '@/types'

type MemberInsertPayload = {
  new?: { id?: string } | null
}

const MEMBER_INSERT_BATCH_MS = 1_000

type UseMembersOptions = {
  search?: string
  status?: MembersListStatusFilter
  type?: MemberType | 'All'
}

export function useMembers(options: UseMembersOptions = {}) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [sessionMemberOverrides, setSessionMemberOverrides] = useState(() => getSessionMemberOverrides())
  const membersQuery = useQuery({
    queryKey: queryKeys.members.all,
    queryFn: fetchPersistedMembers,
    placeholderData: keepPreviousData,
    staleTime: MEMBERS_LIST_STALE_MS,
    gcTime: KEEP_UNUSED_QUERY_MS,
  })

  useEffect(() => subscribeToSessionMemberOverrides(setSessionMemberOverrides), [])

  useEffect(() => {
    if (!user?.id) {
      return
    }

    const supabase = createClient()
    const insertedMemberIds = new Set<string>()
    let hasUnknownInsert = false
    let insertTimer: ReturnType<typeof setTimeout> | undefined

    // One new member adds one row. Several at once, such as a device sync, reload the list one time.
    const applyInserts = () => {
      const [memberId] = insertedMemberIds
      const isSingleInsert = insertedMemberIds.size === 1 && !hasUnknownInsert

      clearTimeout(insertTimer)
      insertTimer = undefined
      insertedMemberIds.clear()
      hasUnknownInsert = false

      void (isSingleInsert
        ? refreshNewMember(queryClient, memberId)
        : reloadAllMembers(queryClient))
    }

    const channel = supabase
      .channel(`members-inserts-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'members',
        },
        (payload: MemberInsertPayload) => {
          if (payload.new?.id) {
            insertedMemberIds.add(payload.new.id)
          } else {
            hasUnknownInsert = true
          }

          clearTimeout(insertTimer)
          insertTimer = setTimeout(applyInserts, MEMBER_INSERT_BATCH_MS)
        },
      )
      .subscribe()

    return () => {
      if (insertTimer) {
        applyInserts()
      }

      void supabase.removeChannel(channel)
    }
  }, [queryClient, user?.id])

  const mergedMembers = useMemo(
    () => applySessionMemberOverrides(membersQuery.data ?? [], sessionMemberOverrides),
    [membersQuery.data, sessionMemberOverrides],
  )

  const filteredMembers = useMemo(() => {
    let result = mergedMembers

    if (options.search) {
      result = result.filter((member) => matchesMemberSearch(member, options.search ?? ''))
    }

    const statusFilter = options.status

    if (statusFilter && statusFilter !== 'All') {
      const now = new Date()
      result = result.filter((member) => isMemberInStatusFilter(member, statusFilter, now))
    }

    if (options.type && options.type !== 'All') {
      result = result.filter((member) => member.type === options.type)
    }

    return result
  }, [mergedMembers, options.search, options.status, options.type])

  return {
    members: filteredMembers,
    isLoading: membersQuery.isLoading,
    error: membersQuery.error ?? null,
    refetch: () => membersQuery.refetch(),
  }
}

export function useMember(id: string) {
  const [sessionMemberOverrides, setSessionMemberOverrides] = useState(() => getSessionMemberOverrides())
  const memberQuery = useQuery({
    queryKey: queryKeys.members.detail(id),
    queryFn: () => fetchPersistedMember(id),
    enabled: Boolean(id),
  })

  useEffect(() => subscribeToSessionMemberOverrides(setSessionMemberOverrides), [])

  const mergedMember = useMemo(() => {
    if (!memberQuery.data) {
      return null
    }

    return applySessionMemberOverride(memberQuery.data, sessionMemberOverrides)
  }, [memberQuery.data, sessionMemberOverrides])

  return {
    member: mergedMember,
    isLoading: id ? memberQuery.isLoading : false,
    error: memberQuery.error ?? null,
    refetch: () => memberQuery.refetch(),
  }
}
