import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchMemberMock } = vi.hoisted(() => ({ fetchMemberMock: vi.fn() }))

vi.mock('@/lib/members', () => ({ fetchMember: fetchMemberMock }))

import { refreshChangedMember, refreshNewMember, removeDeletedMember } from '@/lib/member-cache'
import { queryKeys } from '@/lib/query-keys'
import type { Member } from '@/types'

const LIST_KEY = queryKeys.members.all
const LIST_AGE = Date.now() - 4 * 60 * 1000

function createMember(id: string, name = id) {
  return { id, name } as Member
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })

  return { promise, resolve }
}

describe('member cache', () => {
  let queryClient: QueryClient
  const unsubscribes: Array<() => void> = []

  beforeEach(() => {
    // The same defaults as the app, where saved data never expires unless a query says so.
    queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    })
    fetchMemberMock.mockReset()
  })

  afterEach(() => {
    unsubscribes.splice(0).forEach((unsubscribe) => unsubscribe())
    queryClient.clear()
  })

  function saveList(members = [createMember('a'), createMember('b'), createMember('c')]) {
    queryClient.setQueryData(LIST_KEY, members, { updatedAt: LIST_AGE })
  }

  function readList() {
    return queryClient.getQueryData<Member[]>(LIST_KEY)
  }

  function showOnScreen(queryKey: readonly unknown[], queryFn: () => Promise<unknown>) {
    unsubscribes.push(new QueryObserver(queryClient, { queryKey, queryFn }).subscribe(() => {}))
  }

  it('updates only the changed row and keeps the age of the list', async () => {
    const fetchList = vi.fn()
    saveList()
    showOnScreen(LIST_KEY, fetchList)
    fetchMemberMock.mockResolvedValue(createMember('b', 'New name'))

    await refreshChangedMember(queryClient, 'b')

    expect(readList()?.map(({ name }) => name)).toEqual(['a', 'New name', 'c'])
    expect(queryClient.getQueryState(LIST_KEY)).toMatchObject({
      dataUpdatedAt: LIST_AGE,
      isInvalidated: false,
    })
    expect(fetchMemberMock).toHaveBeenCalledTimes(1)
    expect(fetchList).not.toHaveBeenCalled()
  })

  it('sends one request when the member is also on screen', async () => {
    saveList()
    queryClient.setQueryData(queryKeys.members.detail('b'), createMember('b'))
    showOnScreen(queryKeys.members.detail('b'), () => fetchMemberMock('b'))
    fetchMemberMock.mockResolvedValue(createMember('b', 'New name'))

    await refreshChangedMember(queryClient, 'b')

    expect(fetchMemberMock).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(queryKeys.members.detail('b'))).toMatchObject({
      name: 'New name',
    })
  })

  it('sends nothing when neither the list nor the member is saved', async () => {
    await refreshChangedMember(queryClient, 'b')

    expect(fetchMemberMock).not.toHaveBeenCalled()
  })

  it('leaves a list that is already out of date to reload in full', async () => {
    saveList()
    await queryClient.invalidateQueries({ queryKey: LIST_KEY })
    fetchMemberMock.mockResolvedValue(createMember('b', 'New name'))

    await refreshChangedMember(queryClient, 'b')

    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(true)
  })

  it('restarts a list reload that began before the change', async () => {
    const oldReload = createDeferred<Member[]>()
    const fetchList = vi
      .fn()
      .mockReturnValueOnce(oldReload.promise)
      .mockResolvedValue([createMember('b', 'New name')])
    saveList([createMember('b', 'Old name')])
    showOnScreen(LIST_KEY, fetchList)
    void queryClient.refetchQueries({ queryKey: LIST_KEY })
    fetchMemberMock.mockResolvedValue(createMember('b', 'New name'))

    await refreshChangedMember(queryClient, 'b')
    oldReload.resolve([createMember('b', 'Old name')])
    await Promise.resolve()

    expect(fetchList).toHaveBeenCalledTimes(2)
    expect(readList()?.map(({ name }) => name)).toEqual(['New name'])
  })

  it('ignores the answer to a member request that began before the change', async () => {
    const oldRequest = createDeferred<Member>()
    saveList()
    fetchMemberMock
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValue(createMember('b', 'New name'))
    showOnScreen(queryKeys.members.detail('b'), () => fetchMemberMock('b'))

    const refresh = refreshChangedMember(queryClient, 'b')
    oldRequest.resolve(createMember('b', 'Old name'))
    await refresh

    expect(readList()?.map(({ name }) => name)).toEqual(['a', 'New name', 'c'])
    expect(queryClient.getQueryData(queryKeys.members.detail('b'))).toMatchObject({
      name: 'New name',
    })
  })

  it('keeps the newest answer when the same member is refreshed twice at once', async () => {
    const firstRequest = createDeferred<Member>()
    saveList()
    fetchMemberMock
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValue(createMember('b', 'Newest name'))

    const first = refreshChangedMember(queryClient, 'b')
    await vi.waitFor(() => expect(fetchMemberMock).toHaveBeenCalledTimes(1))
    const second = refreshChangedMember(queryClient, 'b')
    firstRequest.resolve(createMember('b', 'Older name'))
    await Promise.all([first, second])

    expect(readList()?.map(({ name }) => name)).toEqual(['a', 'Newest name', 'c'])
    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(false)
  })

  it.each([
    ['the member cannot be loaded', () => fetchMemberMock.mockRejectedValue(new Error('Offline'))],
    ['the list does not have the member', () => fetchMemberMock.mockResolvedValue(createMember('z'))],
  ])('falls back to a full reload when %s', async (_reason, prepare) => {
    saveList()
    prepare()

    await refreshChangedMember(queryClient, 'z')

    expect(readList()).toHaveLength(3)
    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(true)
  })

  it('adds a new member to the top once', async () => {
    saveList()
    fetchMemberMock.mockResolvedValue(createMember('new'))

    await refreshNewMember(queryClient, 'new')
    await refreshNewMember(queryClient, 'new')

    expect(readList()?.map(({ id }) => id)).toEqual(['new', 'a', 'b', 'c'])
  })

  it('removes a deleted member without a request', async () => {
    saveList()

    await removeDeletedMember(queryClient, 'b')

    expect(readList()?.map(({ id }) => id)).toEqual(['a', 'c'])
    expect(fetchMemberMock).not.toHaveBeenCalled()
  })

  it('marks lists built from members out of date, and cards only when they changed', async () => {
    const memberKeys = [
      queryKeys.dashboard.stats,
      queryKeys.dashboard.recentMembers,
      [...queryKeys.dashboard.expiringMembers, 8],
      queryKeys.memberPicker.list('all', false),
    ]
    const cardKeys = [queryKeys.cards.available, queryKeys.cards.inventory]
    const readInvalidated = (keys: ReadonlyArray<readonly unknown[]>) =>
      keys.map((key) => queryClient.getQueryState(key)?.isInvalidated)
    ;[...memberKeys, ...cardKeys].forEach((key) => queryClient.setQueryData(key, []))

    await refreshChangedMember(queryClient, 'b')
    expect(readInvalidated(memberKeys)).toEqual([true, true, true, true])
    expect(readInvalidated(cardKeys)).toEqual([false, false])

    await refreshChangedMember(queryClient, 'b', { cardsChanged: true })
    expect(readInvalidated(cardKeys)).toEqual([true, true])
  })
})
