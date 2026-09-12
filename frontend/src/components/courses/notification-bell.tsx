import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { courseApi } from '@/services/courses'

export function NotificationBell() {
  const location = useLocation(); const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let active = true
    const refresh = () => { courseApi.get<{ count: number }>('/notifications/unread-count').then((result) => { if (active) setCount(result.count) }).catch(() => { if (active) setCount(null) }) }
    refresh(); window.addEventListener('eduvault:notifications', refresh)
    return () => { active = false; window.removeEventListener('eduvault:notifications', refresh) }
  }, [location.pathname])
  return <Link to="/notifications" className="relative grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={count === null ? 'Notifications' : `Notifications, ${count} unread`}><Bell className="size-5" aria-hidden="true" />{Boolean(count) && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">{count! > 99 ? '99+' : count}</span>}</Link>
}
