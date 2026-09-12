import { useEffect, useState } from 'react'
import { courseApi } from '@/services/courses'

export function useCourseData<T>(path: string | null) {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null })
  const key = `${path}:${revision}`
  useEffect(() => {
    if (!path) return
    let active = true
    courseApi.get<T>(path).then((data) => {
      if (active) setState({ key, data, error: null })
    }).catch((error: Error) => {
      if (active) setState({ key, data: null, error: error.message })
    })
    return () => { active = false }
  }, [path, key])
  const current = state.key === key
  return { data: current ? state.data : null, error: current ? state.error : null, loading: Boolean(path && !current), refresh: () => setRevision((value) => value + 1) }
}
