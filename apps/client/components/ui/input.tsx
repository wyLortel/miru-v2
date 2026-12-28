import * as React from 'react'
import { cn } from 'cn'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-10 w-full max-md:min-h-11 min-w-0 rounded-field border border-input bg-background px-3 py-2 text-fs-16 transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground hover:border-fg-3 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary-200 focus-visible:outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-line disabled:bg-muted disabled:text-fg-mute aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-danger-bg md:text-fs-15 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
