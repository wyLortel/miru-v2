import * as React from 'react'
import { cn } from 'cn'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-field border border-input bg-background px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground hover:border-fg-3 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary-200 focus-visible:outline-none disabled:cursor-not-allowed disabled:border-line disabled:bg-muted disabled:text-fg-mute aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-danger-bg md:text-fs-15 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
