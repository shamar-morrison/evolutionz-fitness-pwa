import { isCancelledError, onlineManager, type QueryClient } from '@tanstack/react-query'
import { fetchMember } from '@/lib/members'
import { MEMBERS_LIST_STALE_MS } from '@/lib/query-cache-times'
import { queryKeys } from '@/lib/query-keys'
import type { Member } from '@/types'

type RefreshMemberOptions = {
  /** Also refreshes the card lists, for changes that assign, free or block a card. */
  cardsChanged?: boolean
}

function invalidateMembersList(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.members.all })
}

/** Data built from members. Anything not on screen is only marked out of date, without a request. */
function invalidateMemberSummaries(
  queryClient: QueryClient,
  { cardsChanged = false }: RefreshMemberOptions = {},
) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.memberPicker.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    ...(cardsChanged ? [queryClient.invalidateQueries({ queryKey: queryKeys.cards.all })] : []),
  ])
}

/**
 * Returns the saved members list, unless it needs a full reload: it is out of date, or a request that
 * may have started before the change would overwrite the edit with old data.
 */
function getEditableMembersList(queryClient: QueryClient) {
  const list = queryClient.getQueryState<Member[]>(queryKeys.members.all)

  if (
    !list?.data ||
    list.isInvalidated ||
    list.fetchStatus !== 'idle' ||
    Date.now() - list.dataUpdatedAt >= MEMBERS_LIST_STALE_MS
  ) {
    return null
  }

  return { members: list.data, updatedAt: list.dataUpdatedAt }
}

/** Edits the saved members list in place, or reloads it when that is not possible. */
async function editMembersList(
  queryClient: QueryClient,
  edit: (members: Member[]) => Member[] | null,
) {
  const list = getEditableMembersList(queryClient)
  const editedMembers = list && edit(list.members)

  if (!list || !editedMembers) {
    await invalidateMembersList(queryClient)
    return
  }

  queryClient.setQueryData<Member[]>(queryKeys.members.all, editedMembers, {
    // Keeps the list's real age, so frequent edits cannot hide changes made by other staff.
    updatedAt: list.updatedAt,
  })
}

async function refreshMemberRow(queryClient: QueryClient, memberId: string, isNew: boolean) {
  const detailKey = queryKeys.members.detail(memberId)

  // A request sent before the change could still answer with the old details.
  await queryClient.cancelQueries({ queryKey: detailKey, exact: true })

  const listBeforeRequest = getEditableMembersList(queryClient)

  // Offline, fetchQuery would wait for the connection and hold up whoever is waiting on this refresh.
  if (!listBeforeRequest || !onlineManager.isOnline()) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: detailKey }),
      invalidateMembersList(queryClient),
    ])
    return
  }

  let member: Member

  try {
    member = await queryClient.fetchQuery({
      queryKey: detailKey,
      queryFn: () => fetchMember(memberId),
      staleTime: 0,
    })
  } catch (error) {
    // Cancelled means a newer refresh of the same member has taken over.
    if (!isCancelledError(error)) {
      await invalidateMembersList(queryClient)
    }

    return
  }

  // Row edits keep the list's time, so a new time means a full reload finished during this request.
  // It started after the change, so its row is at least as new as this one.
  if (
    queryClient.getQueryState(queryKeys.members.all)?.dataUpdatedAt !== listBeforeRequest.updatedAt
  ) {
    return
  }

  await editMembersList(queryClient, (members) => {
    if (members.some(({ id }) => id === memberId)) {
      return members.map((current) => (current.id === memberId ? member : current))
    }

    // The list is sorted by newest first.
    return isNew ? [member, ...members] : null
  })
}

/** Call after a change that can touch many members, or when it is not known which one changed. */
export async function reloadAllMembers(queryClient: QueryClient) {
  await Promise.all([
    invalidateMembersList(queryClient),
    invalidateMemberSummaries(queryClient, { cardsChanged: true }),
  ])
}

/** Call after changing one member. Updates that member's row instead of reloading the full list. */
export async function refreshChangedMember(
  queryClient: QueryClient,
  memberId: string,
  options?: RefreshMemberOptions,
) {
  await Promise.all([
    refreshMemberRow(queryClient, memberId, false),
    invalidateMemberSummaries(queryClient, options),
  ])
}

/** Call after adding one member. Adds a row instead of reloading the full list. */
export async function refreshNewMember(queryClient: QueryClient, memberId: string) {
  await Promise.all([
    refreshMemberRow(queryClient, memberId, true),
    invalidateMemberSummaries(queryClient, { cardsChanged: true }),
  ])
}

/** Call after deleting one member. Removes the row instead of reloading the full list. */
export async function removeDeletedMember(queryClient: QueryClient, memberId: string) {
  // A refresh that is still loading this member would add the row back.
  await queryClient.cancelQueries({ queryKey: queryKeys.members.detail(memberId), exact: true })

  await Promise.all([
    editMembersList(queryClient, (members) => members.filter(({ id }) => id !== memberId)),
    invalidateMemberSummaries(queryClient, { cardsChanged: true }),
  ])
}
