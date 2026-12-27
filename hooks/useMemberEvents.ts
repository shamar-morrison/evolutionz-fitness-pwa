'use client'

import { useQuery } from '@tanstack/react-query'
import {
  MEMBER_EVENTS_PAGE_SIZE,
  fetchMemberEvents,
  type MemberEventsResponse,
} from '@/lib/member-events'
import { KEEP_UNUSED_QUERY_MS } from '@/lib/query-cache-times'
import { queryKeys } from '@/lib/query-keys'

export function useMemberEvents(id: string, page: number) {
  return useQuery<MemberEventsResponse, Error>({
    queryKey: queryKeys.members.events(id, page),
    queryFn: () => fetchMemberEvents(id, page, MEMBER_EVENTS_PAGE_SIZE),
    // Every load runs jobs on the door device, so it is kept until someone asks for a refresh.
    staleTime: 10 * 60 * 1000,
    gcTime: KEEP_UNUSED_QUERY_MS,
    enabled: Boolean(id),
  })
}
