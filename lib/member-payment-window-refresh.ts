type MemberPaymentWindowUpdateResult = PromiseLike<{
  error: {
    message: string
  } | null
}>

type MemberPaymentWindowUpdateQuery = MemberPaymentWindowUpdateResult & {
  eq(column: string, value: string): MemberPaymentWindowUpdateQuery
  is(column: string, value: null): MemberPaymentWindowUpdateQuery
  gte(column: string, value: string): MemberPaymentWindowUpdateQuery
}

export type MemberPaymentWindowRefreshClient = {
  from(table: 'member_payments'): {
    update(values: {
      membership_begin_time: string
      membership_end_time: string
    }): MemberPaymentWindowUpdateQuery
  }
}

export type RefreshUnsentMembershipPaymentDatesInput = {
  memberId: string
  previousBeginTime: string | null
  previousEndTime: string | null
  nextBeginTime: string
  nextEndTime: string
  requestCreatedAt: string
}

export type RefreshUnsentMembershipPaymentDatesResult =
  | {
      ok: true
    }
  | {
      ok: false
      error: string
    }

function normalizeText(value: string | null | undefined) {
  return typeof value === 'string' ? value.trim() : ''
}

export async function refreshUnsentMembershipPaymentDates(
  supabase: MemberPaymentWindowRefreshClient,
  {
    memberId,
    previousBeginTime,
    previousEndTime,
    nextBeginTime,
    nextEndTime,
    requestCreatedAt,
  }: RefreshUnsentMembershipPaymentDatesInput,
): Promise<RefreshUnsentMembershipPaymentDatesResult> {
  if (!normalizeText(requestCreatedAt)) {
    return {
      ok: false,
      error: 'Missing request creation timestamp.',
    }
  }

  let query = supabase
    .from('member_payments')
    .update({
      membership_begin_time: nextBeginTime,
      membership_end_time: nextEndTime,
    })
    .eq('member_id', memberId)
    .eq('payment_type', 'membership')
    .is('receipt_sent_at', null)

  query =
    previousBeginTime === null
      ? query.is('membership_begin_time', null)
      : query.eq('membership_begin_time', previousBeginTime)

  query =
    previousEndTime === null
      ? query.is('membership_end_time', null)
      : query.eq('membership_end_time', previousEndTime)

  query = query.gte('created_at', requestCreatedAt)

  const { error } = await query

  if (error) {
    return {
      ok: false,
      error: error.message,
    }
  }

  return { ok: true }
}
