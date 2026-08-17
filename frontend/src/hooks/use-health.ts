import { useEffect, useState } from 'react'

import { getHealth, type HealthResponse } from '@/services/api'

type HealthState =
  | { status: 'loading' }
  | { status: 'connected'; data: HealthResponse }
  | { status: 'unavailable' }

export function useHealth() {
  const [state, setState] = useState<HealthState>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    getHealth()
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'connected', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'unavailable' })
      })

    return () => controller.abort()
  }, [])

  return state
}

