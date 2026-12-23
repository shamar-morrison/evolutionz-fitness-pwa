'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

const MAX_NETWORK_RETRIES = 2

/**
 * Retries only when the request never reached the server, which fetch reports as a TypeError.
 * Retrying timeouts and server errors would add load exactly when the database is struggling.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  return error instanceof TypeError && failureCount < MAX_NETWORK_RETRIES
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: shouldRetryQuery,
      },
    },
  })
}

type QueryProviderProps = {
  children: ReactNode
}

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(createQueryClient)

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
