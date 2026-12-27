/**
 * React Query drops data 5 minutes after the last screen using it closes, whatever its `staleTime`.
 * Use this as the `gcTime` of any query that should stay fresh for longer than that.
 */
export const KEEP_UNUSED_QUERY_MS = 30 * 60 * 1000

/** How long the members list can go without a full reload that picks up other people's edits. */
export const MEMBERS_LIST_STALE_MS = 10 * 60 * 1000
