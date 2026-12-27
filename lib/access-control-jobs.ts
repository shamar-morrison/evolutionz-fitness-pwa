import { getSupabaseAdminClient } from '@/lib/supabase-admin'

const DEFAULT_MAX_WAIT_MS = 10_000

export type AccessControlJobStatus = 'pending' | 'processing' | 'done' | 'failed'

type AccessControlJob = {
  id: string
  status: AccessControlJobStatus
  result: unknown
  error: string | null
}

type AccessControlQueryError = {
  message: string
}

type AccessControlQueryResult<T> = PromiseLike<{
  data: T | null
  error: AccessControlQueryError | null
}>

export type AccessControlJobsClient = {
  from(table: 'access_control_jobs'): {
    insert(values: { type: string; payload: unknown }): {
      select(columns: 'id'): {
        single(): AccessControlQueryResult<{ id: string }>
      }
    }
    select(columns: string): {
      eq(column: 'id', value: string): {
        maybeSingle(): AccessControlQueryResult<AccessControlJob>
      }
    }
    update(values: { status: 'failed'; error: string; updated_at: string }): {
      eq(column: 'id', value: string): {
        eq(column: 'status', value: 'pending'): PromiseLike<{
          error: AccessControlQueryError | null
        }>
      }
    }
  }
}

type AccessControlJobMessages = {
  createErrorPrefix: string
  missingJobIdMessage: string
  readErrorPrefix: (jobId: string) => string
  missingJobMessage: (jobId: string) => string
  failedJobMessage: string
  timeoutMessage: string
}

type CreateAndWaitOptions = {
  jobType: string
  payload: unknown
  messages: AccessControlJobMessages
  pollIntervalMs?: number
  maxWaitMs?: number
  // Stops a job that nobody picked up from running after this call has given up on it. Leave this off
  // for jobs that must still reach the door device late, such as membership date changes.
  cancelIfUnclaimed?: boolean
  supabase?: AccessControlJobsClient
}

export type AccessControlJobOutcome =
  | {
      status: 'done'
      jobId: string
      result: unknown
    }
  | {
      status: 'failed' | 'timeout'
      jobId: string
      error: string
      httpStatus: 502 | 504
    }

// Most jobs finish within a few seconds. Longer ones are checked less often to spare the database.
function getDefaultPollIntervalMs(waitedMs: number) {
  if (waitedMs < 5_000) {
    return 500
  }

  return waitedMs < 15_000 ? 1_000 : 2_000
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function cancelUnclaimedJob(
  supabase: AccessControlJobsClient,
  jobId: string,
  reason: string,
) {
  try {
    const { error } = await supabase
      .from('access_control_jobs')
      .update({ status: 'failed', error: reason, updated_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('status', 'pending')

    if (error) {
      throw new Error(error.message)
    }
  } catch (error) {
    console.error(`Failed to cancel access control job ${jobId}:`, error)
  }
}

async function waitForAccessControlJob(
  jobId: string,
  {
    messages,
    pollIntervalMs,
    maxWaitMs = DEFAULT_MAX_WAIT_MS,
    supabase,
  }: Omit<CreateAndWaitOptions, 'jobType' | 'payload' | 'cancelIfUnclaimed'>,
): Promise<AccessControlJobOutcome> {
  const supabaseClient =
    supabase ?? (getSupabaseAdminClient() as unknown as AccessControlJobsClient)
  const startedAt = Date.now()

  while (true) {
    const { data: job, error } = await supabaseClient
      .from('access_control_jobs')
      .select('id, status, result, error')
      .eq('id', jobId)
      .maybeSingle()

    if (error) {
      throw new Error(`${messages.readErrorPrefix(jobId)}: ${error.message}`)
    }

    if (!job) {
      throw new Error(messages.missingJobMessage(jobId))
    }

    if (job.status === 'done') {
      return {
        status: 'done',
        jobId,
        result: job.result,
      }
    }

    if (job.status === 'failed') {
      return {
        status: 'failed',
        jobId,
        error: job.error ?? messages.failedJobMessage,
        httpStatus: 502,
      }
    }

    const waitedMs = Date.now() - startedAt

    if (waitedMs >= maxWaitMs) {
      return {
        status: 'timeout',
        jobId,
        error: messages.timeoutMessage,
        httpStatus: 504,
      }
    }

    // The last check always lands on the deadline, however long the usual gap is by then.
    await sleep(
      Math.min(pollIntervalMs ?? getDefaultPollIntervalMs(waitedMs), maxWaitMs - waitedMs),
    )
  }
}

export async function createAndWaitForAccessControlJob({
  jobType,
  payload,
  messages,
  pollIntervalMs,
  maxWaitMs,
  cancelIfUnclaimed = false,
  supabase,
}: CreateAndWaitOptions): Promise<AccessControlJobOutcome> {
  const supabaseClient =
    supabase ?? (getSupabaseAdminClient() as unknown as AccessControlJobsClient)

  const { data: job, error } = await supabaseClient
    .from('access_control_jobs')
    .insert({
      type: jobType,
      payload,
    })
    .select('id')
    .single()

  if (error) {
    throw new Error(`${messages.createErrorPrefix}: ${error.message}`)
  }

  if (!job) {
    throw new Error(messages.missingJobIdMessage)
  }

  try {
    const outcome = await waitForAccessControlJob(job.id, {
      messages,
      pollIntervalMs,
      maxWaitMs,
      supabase: supabaseClient,
    })

    if (cancelIfUnclaimed && outcome.status === 'timeout') {
      await cancelUnclaimedJob(supabaseClient, job.id, messages.timeoutMessage)
    }

    return outcome
  } catch (error) {
    if (cancelIfUnclaimed) {
      await cancelUnclaimedJob(supabaseClient, job.id, messages.failedJobMessage)
    }

    throw error
  }
}
