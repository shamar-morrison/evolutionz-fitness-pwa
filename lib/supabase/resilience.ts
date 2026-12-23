const SUPABASE_REQUEST_TIMEOUT_MS = 10_000

/** Stops session and profile requests from hanging when Supabase is not responding. */
export function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(SUPABASE_REQUEST_TIMEOUT_MS)

  return fetch(input, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal,
  })
}

/** Tells an outage apart from an invalid session, so an outage does not look like a sign-out. */
export function isAuthServiceUnavailable(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }

  const { name, status } = error as { name?: unknown; status?: unknown }

  return (
    name === 'AuthRetryableFetchError' ||
    name === 'AuthUnknownError' ||
    (typeof status === 'number' && status >= 500)
  )
}
