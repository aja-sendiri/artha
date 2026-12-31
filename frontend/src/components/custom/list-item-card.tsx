import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type ListStackElement = 'div' | 'ul';
export type ListItemCardElement = 'article' | 'li' | 'div';

export interface ListStackProps extends HTMLAttributes<HTMLElement> {
  readonly as?: ListStackElement;
}

export interface ListItemCardProps extends HTMLAttributes<HTMLElement> {
  readonly as?: ListItemCardElement;
  readonly interactive?: boolean;
}

export function ListStack({ as = 'div', className, ...props }: ListStackProps) {
  const classes = cn('flex flex-col gap-3', className);
  if (as === 'ul') {
    return <ul className={classes} {...props} />;
  }
  return <div className={classes} {...props} />;
}

export function ListItemCard({
  as = 'article',
  interactive = true,
  className,
  ...props
}: ListItemCardProps) {
  const classes = cn(
    'group relative overflow-hidden rounded-xl border border-border bg-card shadow-none transition-colors duration-150 ease-in-out motion-reduce:transition-none',
    interactive && 'hover:border-foreground/20',
    className,
  );
  if (as === 'li') {
    return <li className={classes} {...props} />;
  }
  if (as === 'div') {
    return <div className={classes} {...props} />;
  }
  return <article className={classes} {...props} />;
}
