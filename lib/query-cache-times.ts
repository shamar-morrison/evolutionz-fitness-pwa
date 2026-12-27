/**
 * React Query drops data 5 minutes after the last screen using it closes, whatever its `staleTime`.
 * Use this as the `gcTime` of any query that should stay fresh for longer than that.
 */
export const KEEP_UNUSED_QUERY_MS = 30 * 60 * 1000
