// @vitest-environment jsdom

import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MemberAccessFields, type MemberFormState } from '@/components/member-form-fields'

vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

function createFormState(startDate: string): MemberFormState {
  return {
    name: '',
    gender: '',
    email: '',
    phone: '',
    joinedDate: '',
    selectedInventoryCardNo: '',
    memberTypeId: '',
    remark: '',
    startDate,
    startTime: '00:00:00',
    duration: '1_month',
    photoFile: null,
  }
}

function Harness({ initialStartDate }: { initialStartDate: string }) {
  const [formData, setFormData] = useState(() => createFormState(initialStartDate))
  const [isOpen, setIsOpen] = useState(true)

  return (
    <div>
      <output data-testid="start-date-value">{formData.startDate}</output>
      <MemberAccessFields
        calculatedEndTime={null}
        formData={formData}
        idPrefix="test"
        isStartDatePickerOpen={isOpen}
        isSubmitting={false}
        minimumStartDate="2026-12-09"
        setFormData={setFormData}
        setIsStartDatePickerOpen={setIsOpen}
      />
    </div>
  )
}

function getYearOptions(container: HTMLElement) {
  const selects = container.querySelectorAll('select')
  const yearSelect = selects[selects.length - 1]

  return Array.from(yearSelect.options).map((option) => option.value)
}

function getDayButton(container: HTMLElement, day: string) {
  const button = Array.from(
    container.querySelectorAll<HTMLButtonElement>('td:not(.rdp-outside) button'),
  ).find((candidate) => candidate.textContent === day)

  if (!button) {
    throw new Error(`Day ${day} not found`)
  }

  return button
}

describe('member start date calendar', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0))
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
    vi.useRealTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
  })

  it('lets a December start date move into next year', async () => {
    await act(async () => {
      root.render(<Harness initialStartDate="2026-12-09" />)
    })

    const yearOptions = getYearOptions(container)
    expect(yearOptions).toContain('2027')
    expect(yearOptions).not.toContain('2028')

    const nextMonthButton = container.querySelector<HTMLButtonElement>('.rdp-button_next')
    expect(nextMonthButton?.getAttribute('aria-disabled')).not.toBe('true')

    await act(async () => {
      nextMonthButton?.click()
    })

    await act(async () => {
      getDayButton(container, '15').click()
    })

    expect(container.querySelector('[data-testid="start-date-value"]')?.textContent).toBe(
      '2027-01-15',
    )
  })

  it('still blocks start dates before today', async () => {
    await act(async () => {
      root.render(<Harness initialStartDate="2026-12-09" />)
    })

    expect(getDayButton(container, '8').disabled).toBe(true)
    expect(getDayButton(container, '9').disabled).toBe(false)
  })

  it('keeps a stored start date beyond the default range reachable', async () => {
    await act(async () => {
      root.render(<Harness initialStartDate="2028-02-10" />)
    })

    expect(getYearOptions(container)).toContain('2028')
    expect(container.textContent).toContain('Feb')
  })
})
