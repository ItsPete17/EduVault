import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const focusableSelector = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function ModalDialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  panelClassName,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children?: ReactNode
  footer: ReactNode
  panelClassName?: string
}) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = window.setTimeout(() => {
      const firstControl = dialogRef.current?.querySelector<HTMLElement>(focusableSelector)
      ;(firstControl ?? dialogRef.current)?.focus()
    }, 0)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector))
      if (!controls.length) {
        event.preventDefault()
        dialogRef.current.focus()
        return
      }
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [onClose, open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto p-4 sm:p-6">
      <button type="button" className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} aria-label="Close dialog" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-dialog-title"
        aria-describedby={description ? 'modal-dialog-description' : undefined}
        tabIndex={-1}
        className={cn('relative z-10 w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl', panelClassName)}
      >
        <div className="flex items-start gap-4 border-b border-border p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <h2 id="modal-dialog-title" className="text-lg font-bold tracking-[-0.025em] text-card-foreground">{title}</h2>
            {description && <p id="modal-dialog-description" className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>}
          </div>
          <Button type="button" variant="ghost" size="icon" className="-mr-2 -mt-2 shrink-0" onClick={onClose} aria-label="Close dialog"><X aria-hidden="true" /></Button>
        </div>
        {children && <div className="p-5 sm:p-6">{children}</div>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/25 p-4 sm:px-6">{footer}</div>
      </div>
    </div>
  )
}
