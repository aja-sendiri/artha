import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export interface FieldLabelProps extends ComponentPropsWithoutRef<'label'> {
  readonly required?: boolean;
}

export function FieldLabel({
  required = false,
  className,
  children,
  ...props
}: FieldLabelProps) {
  return (
    <label
      className={cn('text-sm font-medium text-foreground', className)}
      {...props}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="ml-0.5 text-destructive">
          *
        </span>
      )}
    </label>
  );
}
