import { cn } from '@/lib/utils'

export const MEMBERSHIP_DATES_UPDATE_APPROVAL_NOTICE =
  'This member also has a pending membership dates update. Approve the dates update first so the receipt shows the correct dates.'

export const MEMBERSHIP_DATES_UPDATE_RECEIPT_NOTICE =
  'This member also has a pending membership dates update. Approve it before sending so the receipt shows the correct dates.'

type PendingMembershipDatesUpdateNoticeProps = {
  message: string
  className?: string
}

export function PendingMembershipDatesUpdateNotice({
  message,
  className,
}: PendingMembershipDatesUpdateNoticeProps) {
  return (
    <div
      role="status"
      className={cn(
        'rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900',
        className,
      )}
    >
      {message}
    </div>
  )
}
