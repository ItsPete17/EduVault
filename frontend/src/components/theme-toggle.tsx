import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Check, Laptop, Moon, Sun } from 'lucide-react'

import { useTheme, type Theme } from '@/components/theme-context'
import { Button } from '@/components/ui/button'

const options: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Laptop },
]

export function ThemeToggle({ inverse = false }: { inverse?: boolean }) {
  const { theme, setTheme } = useTheme()
  const ActiveIcon = options.find((option) => option.value === theme)?.icon ?? Laptop

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={inverse ? 'text-sidebar-foreground hover:bg-white/10 hover:text-white' : undefined}
          aria-label="Choose color theme"
        >
          <ActiveIcon aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-36 rounded-lg border border-border bg-card p-1.5 text-card-foreground shadow-soft"
        >
          {options.map(({ value, label, icon: Icon }) => (
            <DropdownMenu.Item
              key={value}
              onSelect={() => setTheme(value)}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none hover:bg-muted focus:bg-muted"
            >
              <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>{label}</span>
              {theme === value && <Check className="ml-auto size-4 text-primary" aria-hidden="true" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
