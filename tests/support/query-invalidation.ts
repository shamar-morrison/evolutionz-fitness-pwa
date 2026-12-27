import { expect, vi, type Mock } from 'vitest'

type InvalidateFilters = { queryKey: readonly unknown[] }

/**
 * Fails when one action invalidates a query twice, through the same key or through a key that starts
 * with another one. React Query sends a separate request for each, so the overlap is wasted load.
 */
export async function expectNoOverlappingInvalidations(invalidateQueriesMock: Mock) {
  const { partialMatchKey } =
    await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  const keys = invalidateQueriesMock.mock.calls.map(
    ([filters]) => (filters as InvalidateFilters).queryKey,
  )
  const overlaps = keys.flatMap((key, index) =>
    keys
      .filter((other, otherIndex) => otherIndex !== index && partialMatchKey(key, other))
      .map((other) => `${JSON.stringify(key)} is already covered by ${JSON.stringify(other)}`),
  )

  expect(keys.length).toBeGreaterThan(0)
  expect(overlaps).toEqual([])
}
