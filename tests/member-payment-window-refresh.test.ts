import { describe, expect, it } from 'vitest'
import {
  type MemberPaymentWindowRefreshClient,
  refreshUnsentMembershipPaymentDates,
} from '@/lib/member-payment-window-refresh'

type PaymentRow = {
  id: string
  member_id: string
  payment_type: 'membership' | 'card_fee'
  receipt_sent_at: string | null
  membership_begin_time: string | null
  membership_end_time: string | null
  created_at: string
  amount_paid: number
  receipt_number: string | null
}

const PREVIOUS_BEGIN_TIME = '2026-04-01T00:00:00+00:00'
const PREVIOUS_END_TIME = '2026-04-28T23:59:59+00:00'
const NEXT_BEGIN_TIME = '2026-05-01T00:00:00'
const NEXT_END_TIME = '2026-06-27T23:59:59'
const REQUEST_CREATED_AT = '2026-04-15T10:00:00.000Z'

function createPaymentRow(overrides: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: overrides.id ?? 'payment-1',
    member_id: overrides.member_id ?? 'member-1',
    payment_type: overrides.payment_type ?? 'membership',
    receipt_sent_at:
      overrides.receipt_sent_at !== undefined ? overrides.receipt_sent_at : null,
    membership_begin_time:
      overrides.membership_begin_time !== undefined
        ? overrides.membership_begin_time
        : PREVIOUS_BEGIN_TIME,
    membership_end_time:
      overrides.membership_end_time !== undefined
        ? overrides.membership_end_time
        : PREVIOUS_END_TIME,
    created_at: overrides.created_at ?? '2026-04-16T10:00:00.000Z',
    amount_paid: overrides.amount_paid ?? 12000,
    receipt_number: overrides.receipt_number ?? 'EF-2026-00001',
  }
}

function createRefreshClient({
  rows,
  updateError = null,
}: {
  rows: PaymentRow[]
  updateError?: string | null
}) {
  const predicates: Array<(row: PaymentRow) => boolean> = []
  let updateValues: Record<string, string> | null = null

  const query = {
    eq(column: string, value: string) {
      predicates.push((row) => row[column as keyof PaymentRow] === value)
      return query
    },
    is(column: string, value: null) {
      predicates.push((row) => row[column as keyof PaymentRow] === value)
      return query
    },
    gte(column: string, value: string) {
      predicates.push(
        (row) =>
          new Date(String(row[column as keyof PaymentRow])).getTime() >=
          new Date(value).getTime(),
      )
      return query
    },
    then(resolve: (result: { error: { message: string } | null }) => void) {
      if (updateError) {
        resolve({ error: { message: updateError } })
        return
      }

      for (const row of rows) {
        if (predicates.every((predicate) => predicate(row))) {
          Object.assign(row, updateValues)
        }
      }

      resolve({ error: null })
    },
  }

  const client = {
    from(table: string) {
      expect(table).toBe('member_payments')

      return {
        update(values: Record<string, string>) {
          updateValues = values
          return query
        },
      }
    },
  } as unknown as MemberPaymentWindowRefreshClient

  return { client, rows }
}

function runRefresh(
  client: MemberPaymentWindowRefreshClient,
  overrides: Partial<Parameters<typeof refreshUnsentMembershipPaymentDates>[1]> = {},
) {
  return refreshUnsentMembershipPaymentDates(client, {
    memberId: 'member-1',
    previousBeginTime: PREVIOUS_BEGIN_TIME,
    previousEndTime: PREVIOUS_END_TIME,
    nextBeginTime: NEXT_BEGIN_TIME,
    nextEndTime: NEXT_END_TIME,
    requestCreatedAt: REQUEST_CREATED_AT,
    ...overrides,
  })
}

describe('refreshUnsentMembershipPaymentDates', () => {
  it('updates an unsent membership payment created after the request was created', async () => {
    const { client, rows } = createRefreshClient({
      rows: [createPaymentRow()],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: NEXT_BEGIN_TIME,
      membership_end_time: NEXT_END_TIME,
      amount_paid: 12000,
      receipt_number: 'EF-2026-00001',
    })
  })

  it('does not update a payment whose receipt was already sent', async () => {
    const { client, rows } = createRefreshClient({
      rows: [
        createPaymentRow({
          receipt_sent_at: '2026-04-16T11:00:00.000Z',
        }),
      ],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: PREVIOUS_BEGIN_TIME,
      membership_end_time: PREVIOUS_END_TIME,
    })
  })

  it('does not update a payment created before the request existed', async () => {
    const { client, rows } = createRefreshClient({
      rows: [
        createPaymentRow({
          created_at: '2026-04-14T10:00:00.000Z',
        }),
      ],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: PREVIOUS_BEGIN_TIME,
      membership_end_time: PREVIOUS_END_TIME,
    })
  })

  it('does not update a payment for a different member', async () => {
    const { client, rows } = createRefreshClient({
      rows: [
        createPaymentRow({
          member_id: 'member-2',
        }),
      ],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: PREVIOUS_BEGIN_TIME,
      membership_end_time: PREVIOUS_END_TIME,
    })
  })

  it('does not update a payment whose stored dates differ from the member old dates', async () => {
    const { client, rows } = createRefreshClient({
      rows: [
        createPaymentRow({
          membership_begin_time: '2026-03-01T00:00:00+00:00',
        }),
      ],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: '2026-03-01T00:00:00+00:00',
      membership_end_time: PREVIOUS_END_TIME,
    })
  })

  it('does not update card-fee payments', async () => {
    const { client, rows } = createRefreshClient({
      rows: [
        createPaymentRow({
          payment_type: 'card_fee',
        }),
      ],
    })

    await expect(runRefresh(client)).resolves.toEqual({ ok: true })
    expect(rows[0]).toMatchObject({
      membership_begin_time: PREVIOUS_BEGIN_TIME,
      membership_end_time: PREVIOUS_END_TIME,
    })
  })

  it('returns an error result when the refresh update fails', async () => {
    const { client } = createRefreshClient({
      rows: [createPaymentRow()],
      updateError: 'update failed',
    })

    await expect(runRefresh(client)).resolves.toEqual({
      ok: false,
      error: 'update failed',
    })
  })
})
