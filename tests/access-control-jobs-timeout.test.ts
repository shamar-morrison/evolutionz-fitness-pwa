import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAndWaitForAccessControlJob } from '@/lib/access-control-jobs'
import { createFakeAccessControlClient } from '@/tests/support/access-control-client'

vi.mock('@/lib/supabase-admin', () => ({ getSupabaseAdminClient: vi.fn() }))

describe('createAndWaitForAccessControlJob timeouts', () => {
  afterEach(() => {
    vi.useRealTimers()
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
      messages: {
        createErrorPrefix: 'create',
        missingJobIdMessage: 'missing id',
        readErrorPrefix: () => 'read',
        missingJobMessage: () => 'missing',
        failedJobMessage: 'failed',
        timeoutMessage: 'timed out',
      },
      supabase: client,
    })
    await vi.advanceTimersByTimeAsync(11_000)

    await expect(outcomePromise).resolves.toMatchObject({ status: 'timeout' })
    expect(cancelledJobs).toEqual([])
  })
})
