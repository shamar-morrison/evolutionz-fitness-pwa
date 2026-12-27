import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAndWaitForAccessControlJob } from '@/lib/access-control-jobs'
import { createFakeAccessControlClient } from '@/tests/support/access-control-client'

vi.mock('@/lib/supabase-admin', () => ({ getSupabaseAdminClient: vi.fn() }))

const MESSAGES = {
  createErrorPrefix: 'create',
  missingJobIdMessage: 'missing id',
  readErrorPrefix: () => 'read',
  missingJobMessage: () => 'missing',
  failedJobMessage: 'failed',
  timeoutMessage: 'timed out',
}

describe('createAndWaitForAccessControlJob timeouts', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    { name: 'by default', pollIntervalMs: undefined, polls: 44 },
    { name: 'at the interval a caller asks for', pollIntervalMs: 6_000, polls: 11 },
  ])('checks a slow job $name, ending on the deadline', async ({ pollIntervalMs, polls }) => {
    vi.useFakeTimers()
    const startedAt = Date.now()
    const { client } = createFakeAccessControlClient({
      pollResults: [
        { data: { id: 'job-123', status: 'processing', result: null, error: null }, error: null },
      ],
    })
    const from = vi.spyOn(client, 'from')

    const outcomePromise = createAndWaitForAccessControlJob({
      jobType: 'get_member_events',
      payload: {},
      messages: MESSAGES,
      pollIntervalMs,
      maxWaitMs: 60_000,
      supabase: client,
    }).then((outcome) => ({ outcome, waitedMs: Date.now() - startedAt }))
    await vi.advanceTimersByTimeAsync(4_900)
    const earlyPolls = from.mock.calls.length - 1
    await vi.advanceTimersByTimeAsync(60_000)

    await expect(outcomePromise).resolves.toMatchObject({
      outcome: { status: 'timeout' },
      waitedMs: 60_000,
    })
    expect(earlyPolls).toBe(pollIntervalMs ? 1 : 10)
    // The first call creates the job.
    expect(from).toHaveBeenCalledTimes(1 + polls)
  })

  it('leaves other timed out jobs pending so they still reach the door device', async () => {
    vi.useFakeTimers()
    const { client, cancelledJobs } = createFakeAccessControlClient({
      pollResults: [
        { data: { id: 'job-123', status: 'pending', result: null, error: null }, error: null },
      ],
    })

    const outcomePromise = createAndWaitForAccessControlJob({
      jobType: 'add_user',
      payload: {},
      messages: MESSAGES,
      supabase: client,
    })
    await vi.advanceTimersByTimeAsync(11_000)

    await expect(outcomePromise).resolves.toMatchObject({ status: 'timeout' })
    expect(cancelledJobs).toEqual([])
  })
})
