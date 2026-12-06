import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError } from './api/adminApi'

export type AdminError = { message: string; requestId?: string | null; status?: number | null }

export function describeAdminError(error: unknown, fallback: string): AdminError {
  if (!(error instanceof AdminApiError)) return { message: fallback }
  return { message: error.message || fallback, requestId: error.requestId, status: error.status }
}

type Resource<T> = {
  key: string
  data: T | null
  pending: boolean
  error: AdminError | null
  receivedAt: number
}

export function useAdminResource<T>(
  key: string | null,
  read: (signal: AbortSignal) => Promise<T>,
  onUnauthorized: () => void,
) {
  const [state, setState] = useState<Resource<T> | null>(null)
  const request = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    if (key === null) return null
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState((previous) => ({
      key,
      data: previous?.key === key ? previous.data : null,
      receivedAt: previous?.key === key ? previous.receivedAt : 0,
      pending: true,
      error: null,
    }))

    try {
      const data = await read(controller.signal)
      if (controller.signal.aborted) return null
      setState({ key, data, pending: false, error: null, receivedAt: performance.now() })
      return data
    } catch (error) {
      if (controller.signal.aborted) return null
      if (error instanceof AdminApiError && error.status === 401) {
        onUnauthorized()
        return null
      }
      setState((previous) => ({
        key,
        data: previous?.key === key ? previous.data : null,
        receivedAt: previous?.key === key ? previous.receivedAt : 0,
        pending: false,
        error: describeAdminError(error, '데이터를 불러오지 못했습니다.'),
      }))
      return null
    }
  }, [key, onUnauthorized, read])

  useEffect(() => {
    void refresh()
    return () => request.current?.abort()
  }, [refresh])

  const current = state?.key === key ? state : null
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    pending: current?.pending ?? key !== null,
    receivedAt: current?.receivedAt ?? 0,
    refresh,
  }
}
