import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/20261124_refresh_unsent_payment_dates_on_extension_approval.sql',
)

function normalizeSql(sql: string) {
  return sql.replace(/\s+/g, ' ').trim()
}

describe('member extension payment dates refresh migration', () => {
  it('keeps the base extension approval behavior', () => {
    const sql = readFileSync(migrationPath, 'utf8')

    expect(sql).toContain('create or replace function public.approve_member_extension_request(')
    expect(sql).toContain('returns uuid')
    expect(sql).toContain('language plpgsql')
    expect(sql).toContain('from public.member_extension_requests')
    expect(sql).toContain('for update;')
    expect(sql).toContain('from public.members')
    expect(sql).toContain('update public.members')
    expect(sql).toContain('set end_time = v_new_end_time,')
    expect(sql).toContain('update public.member_extension_requests')
    expect(sql).toContain("set status = 'approved',")
    expect(sql).toContain('return v_request.id;')
  })

  it('refreshes only matching unsent membership payments after the member update', () => {
    const sql = normalizeSql(readFileSync(migrationPath, 'utf8'))

    expect(sql).toContain(
      'if v_new_end_time is distinct from v_member.end_time then begin update public.member_payments',
    )
    expect(sql).toContain('set membership_begin_time = v_member.begin_time,')
    expect(sql).toContain('membership_end_time = v_new_end_time')
    expect(sql).toContain('where member_id = v_request.member_id')
    expect(sql).toContain("and payment_type = 'membership'")
    expect(sql).toContain('and receipt_sent_at is null')
    expect(sql).toContain(
      'and membership_begin_time is not distinct from v_member.begin_time',
    )
    expect(sql).toContain(
      'and membership_end_time is not distinct from v_member.end_time',
    )
    expect(sql).toContain('and created_at >= v_request.created_at;')
    expect(sql.indexOf('update public.members')).toBeLessThan(
      sql.indexOf('update public.member_payments'),
    )
    expect(sql.indexOf('update public.member_payments')).toBeLessThan(
      sql.indexOf('update public.member_extension_requests'),
    )
  })

  it('does not fail the approval when the payment refresh raises', () => {
    const sql = normalizeSql(readFileSync(migrationPath, 'utf8'))

    expect(sql).toContain('exception when others then')
    expect(sql).toContain('raise warning')
    expect(sql).toContain('sqlerrm;')
    expect(sql).toContain('end; end if;')
  })
})
