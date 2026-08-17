import { LibraryBig } from 'lucide-react'
import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'

export function BrandLogo({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 rounded-md" aria-label="EduVault home">
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <LibraryBig className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
      </span>
      {!compact && (
        <span className={cn('text-[17px] font-bold tracking-[-0.03em]', inverse ? 'text-white' : 'text-foreground')}>
          EduVault
        </span>
      )}
    </Link>
  )
}

