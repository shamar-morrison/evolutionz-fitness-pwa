// @vitest-environment jsdom

import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/query-keys'

const {
  createInventoryCardMock,
  decommissionInventoryCardMock,
  invalidateQueriesMock,
  toastMock,
  useCardInventoryMock,
} = vi.hoisted(() => ({
  createInventoryCardMock: vi.fn(),
  decommissionInventoryCardMock: vi.fn(),
  invalidateQueriesMock: vi.fn().mockResolvedValue(undefined),
  toastMock: vi.fn(),
  useCardInventoryMock: vi.fn(),
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesMock,
  }),
}))

vi.mock('@/hooks/use-card-inventory', () => ({
  useCardInventory: useCardInventoryMock,
}))

vi.mock('@/hooks/use-toast', () => ({
  toast: toastMock,
}))

vi.mock('@/components/ui/select', async () => {
  const React = await vi.importActual<typeof import('react')>('react')
  const SelectContext = React.createContext<
    | {
        value?: string
        onValueChange?: (value: string) => void
      }
    | undefined
  >(undefined)

  return {
    Select: ({
      children,
      onValueChange,
      value,
    }: {
      children: React.ReactNode
      onValueChange?: (value: string) => void
      value?: string
    }) => (
      <SelectContext.Provider value={{ value, onValueChange }}>
        {children}
      </SelectContext.Provider>
    ),
    SelectContent: ({ children }: React.ComponentProps<'div'>) => <div>{children}</div>,
    SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => {
      const context = React.useContext(SelectContext)

      return (
        <button
          type="button"
          data-select-item-value={value}
          onClick={() => context?.onValueChange?.(value)}
        >
          {children}
        </button>
      )
    },
    SelectTrigger: ({ children, className }: React.ComponentProps<'button'>) => (
      <button type="button" className={className}>
        {children}
      </button>
    ),
    SelectValue: () => {
      const context = React.useContext(SelectContext)

      return <span>{context?.value ?? ''}</span>
    },
  }
})

vi.mock('@/lib/card-inventory', async () => {
  const actual = await vi.importActual<typeof import('@/lib/card-inventory')>(
    '@/lib/card-inventory',
  )

  return {
    ...actual,
    createInventoryCard: createInventoryCardMock,
    decommissionInventoryCard: decommissionInventoryCardMock,
  }
})

vi.mock('@/components/add-access-card-modal', () => ({
  AddAccessCardModal: ({
    open,
    onSuccess,
    createCardAction,
  }: {
    open: boolean
    onSuccess?: (card: { cardNo: string; cardCode: string | null }) => void
    createCardAction: (input: { cardNo: string; cardCode: string }) => Promise<unknown>
  }) =>
    open ? (
      <div>
        <h2>Add Access Card</h2>
        <button
          type="button"
          onClick={async () => {
            await createCardAction({
              cardNo: '1234567890',
              cardCode: 'N39',
            })
            onSuccess?.({
              cardNo: '1234567890',
              cardCode: 'N39',
            })
          }}
        >
          Save Card
        </button>
      </div>
    ) : null,
}))

vi.mock('@/components/confirm-dialog', () => ({
  ConfirmDialog: ({
    open,
    title,
    description,
    confirmLabel,
    cancelLabel = 'Cancel',
    onConfirm,
    onCancel,
    onOpenChange,
  }: {
    open: boolean
    title: string
    description: string
    confirmLabel: string
    cancelLabel?: string
    onConfirm: () => void
    onCancel?: () => void
    onOpenChange: (open: boolean) => void
  }) =>
    open ? (
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            onCancel?.()
            onOpenChange(false)
          }}
        >
          {cancelLabel}
        </button>
      </div>
    ) : null,
}))

import { CardsInventoryPage } from '@/components/cards-inventory-page'

describe('CardsInventoryPage', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    createInventoryCardMock.mockResolvedValue({
      cardNo: '1234567890',
      cardCode: 'N39',
    })
    decommissionInventoryCardMock.mockResolvedValue(undefined)
    useCardInventoryMock.mockReturnValue({
      cards: [
        {
          cardNo: '0102857149',
          cardCode: 'A18',
          createdAt: '2026-05-01T10:00:00.000Z',
        },
      ],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })

    container.remove()
    document.body.innerHTML = ''
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      false
    vi.clearAllMocks()
  })

  async function renderPage() {
    await act(async () => {
      root.render(<CardsInventoryPage />)
    })
  }

  function getButton(label: string, occurrence = 0) {
    const buttons = Array.from(container.querySelectorAll('button')).filter(
      (candidate) => candidate.textContent?.replace(/\s+/gu, ' ').trim() === label,
    )
    const button = buttons[occurrence]

    if (!(button instanceof HTMLButtonElement)) {
      throw new Error(`Button ${label} not found.`)
    }

    return button
  }

  it('opens the add card modal and uses the inventory create action', async () => {
    await renderPage()

    await act(async () => {
      getButton('Add Card').dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Add Access Card')

    await act(async () => {
      getButton('Save Card').dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(createInventoryCardMock).toHaveBeenCalledWith({
      cardNo: '1234567890',
      cardCode: 'N39',
    })
    // The modal, replaced in this test, refreshes the cards itself.
    expect(invalidateQueriesMock).not.toHaveBeenCalled()
  })

  it('confirms and decommissions cards from the inventory list', async () => {
    await renderPage()

    await act(async () => {
      getButton('Decommission').dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Decommission card A18?')
    expect(container.textContent).toContain(
      'This card will be permanently marked as decommissioned and cannot be assigned to any member.',
    )

    await act(async () => {
      getButton('Decommission', 1).dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(decommissionInventoryCardMock).toHaveBeenCalledWith('0102857149')
    expect(invalidateQueriesMock.mock.calls).toEqual([[{ queryKey: queryKeys.cards.all }]])
    expect(toastMock).toHaveBeenCalledWith({
      title: 'Card decommissioned',
      description: '0102857149 is no longer assignable.',
    })
  })
})
