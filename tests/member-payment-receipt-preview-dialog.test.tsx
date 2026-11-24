// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchPreviewMock, sendReceiptMock, toastMock } = vi.hoisted(() => ({
  fetchPreviewMock: vi.fn(),
  sendReceiptMock: vi.fn(),
  toastMock: vi.fn(),
}))

vi.mock('@/lib/member-payment-receipts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/member-payment-receipts')>(
    '@/lib/member-payment-receipts',
  )

  return {
    ...actual,
    fetchMemberPaymentReceiptPreview: fetchPreviewMock,
    sendMemberPaymentReceipt: sendReceiptMock,
  }
})

vi.mock('@/hooks/use-toast', () => ({
  toast: toastMock,
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div>{children}</div> : null,
  DialogContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DialogDescription: ({ children }: React.ComponentProps<'p'>) => <p>{children}</p>,
  DialogFooter: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DialogHeader: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  DialogTitle: ({ children }: React.ComponentProps<'h2'>) => <h2>{children}</h2>,
}))

vi.mock('@/components/ui/skeleton', () => ({
  Skeleton: (props: React.ComponentProps<'div'>) => <div data-testid="skeleton" {...props} />,
}))

import { MemberPaymentReceiptPreviewDialog } from '@/components/member-payment-receipt-preview-dialog'
import { MEMBERSHIP_DATES_UPDATE_RECEIPT_NOTICE } from '@/components/pending-membership-dates-update-notice'
import type { MemberPaymentReceiptPreviewResponse } from '@/lib/member-payment-receipts'

function createPreview(
  overrides: Partial<MemberPaymentReceiptPreviewResponse> = {},
): MemberPaymentReceiptPreviewResponse {
  return {
    ok: true,
    receipt: {
      paymentId: 'payment-1',
      gymName: 'Evolutionz',
      gymAddress: 'Kingston',
      gymContact: '555-0100',
      receiptNumber: 'EF-2026-00001',
      receiptSentAt: null,
      memberName: 'Jane Doe',
      recipientEmail: 'jane@example.com',
      paymentDate: '2026-04-11',
      membershipBeginTime: '2026-04-01T00:00:00',
      membershipEndTime: '2026-04-28T23:59:59',
      paymentType: 'membership',
      paymentLabel: 'General',
      amountPaid: 12000,
      paymentMethod: 'cash',
      recordedByName: 'Admin User',
      notes: null,
    },
    canSend: true,
    disabledReason: null,
    receiptSentAt: null,
    hasPendingMembershipDatesUpdate: true,
    ...overrides,
  }
}

async function flushPromises() {
  for (let index = 0; index < 4; index += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('MemberPaymentReceiptPreviewDialog', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })

    container.remove()
    document.body.innerHTML = ''
    ;(
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = false
    vi.clearAllMocks()
  })

  it('shows the membership dates notice and keeps Send enabled for an unsent receipt', async () => {
    fetchPreviewMock.mockResolvedValue(createPreview())

    await act(async () => {
      root.render(
        <MemberPaymentReceiptPreviewDialog
          memberId="member-1"
          paymentId="payment-1"
          open
          onOpenChange={() => undefined}
        />,
      )
    })
    await flushPromises()

    expect(container.textContent).toContain(MEMBERSHIP_DATES_UPDATE_RECEIPT_NOTICE)

    const sendButton = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === 'Send',
    )

    expect(sendButton).toBeInstanceOf(HTMLButtonElement)
    expect((sendButton as HTMLButtonElement).disabled).toBe(false)
  })

  it('does not show the membership dates notice when the receipt was already sent', async () => {
    fetchPreviewMock.mockResolvedValue(
      createPreview({
        canSend: false,
        disabledReason: 'This receipt has already been sent.',
        receiptSentAt: '2026-04-12T10:00:00.000Z',
        receipt: {
          ...createPreview().receipt,
          receiptSentAt: '2026-04-12T10:00:00.000Z',
        },
      }),
    )

    await act(async () => {
      root.render(
        <MemberPaymentReceiptPreviewDialog
          memberId="member-1"
          paymentId="payment-1"
          open
          onOpenChange={() => undefined}
        />,
      )
    })
    await flushPromises()

    expect(container.textContent).not.toContain(MEMBERSHIP_DATES_UPDATE_RECEIPT_NOTICE)
    expect(container.textContent).toContain('This receipt has already been sent.')
  })

  it('does not show the membership dates notice without a conflict', async () => {
    fetchPreviewMock.mockResolvedValue(
      createPreview({
        hasPendingMembershipDatesUpdate: false,
      }),
    )

    await act(async () => {
      root.render(
        <MemberPaymentReceiptPreviewDialog
          memberId="member-1"
          paymentId="payment-1"
          open
          onOpenChange={() => undefined}
        />,
      )
    })
    await flushPromises()

    expect(container.textContent).not.toContain(MEMBERSHIP_DATES_UPDATE_RECEIPT_NOTICE)
  })
})
