import { isCancelledError, type QueryClient } from '@tanstack/react-query'
import { fetchMember } from '@/lib/members'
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
 * Edits the saved members list in place. Reloads it instead when it is already out of date, or when
 * a request that may have started before the change would overwrite the edit with old data.
 */
async function editMembersList(
  queryClient: QueryClient,
  edit: (members: Member[]) => Member[] | null,
) {
  const list = queryClient.getQueryState<Member[]>(queryKeys.members.all)
  const editedMembers =
    list?.data && !list.isInvalidated && list.fetchStatus === 'idle' ? edit(list.data) : null

  if (!list || !editedMembers) {
    await invalidateMembersList(queryClient)
    return
  }

  queryClient.setQueryData<Member[]>(queryKeys.members.all, editedMembers, {
    // Keeps the list's real age, so frequent edits cannot hide changes made by other staff.
    updatedAt: list.dataUpdatedAt,
  })
}

async function refreshMemberRow(queryClient: QueryClient, memberId: string, isNew: boolean) {
  const detailKey = queryKeys.members.detail(memberId)

  if (!queryClient.getQueryData(queryKeys.members.all)) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: detailKey }),
      invalidateMembersList(queryClient),
    ])
    return
  }

  let member: Member

  try {
    // A request sent before the change could still answer with the old details.
    await queryClient.cancelQueries({ queryKey: detailKey, exact: true })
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
  await Promise.all([
    editMembersList(queryClient, (members) => members.filter(({ id }) => id !== memberId)),
    invalidateMemberSummaries(queryClient, { cardsChanged: true }),
  ])
}
