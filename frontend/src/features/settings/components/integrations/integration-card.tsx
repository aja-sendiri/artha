import { ChevronRightIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { IntegrationCatalogItem } from '@/features/settings/components/integrations/integrations-catalog';
import { IntegrationIcon } from '@/features/settings/components/integrations/integration-icon';
import { cn } from '@/lib/utils';

export type IntegrationConnectionState =
  | 'connected'
  | 'needs_reconnect'
  | 'disconnected'
  | 'coming_soon'
  | 'unavailable';

export interface IntegrationCardProps {
  readonly item: IntegrationCatalogItem;
  readonly state: IntegrationConnectionState;
  readonly subtitle?: string | null;
  readonly onSelect: (item: IntegrationCatalogItem) => void;
}

const BADGE_CONFIG: Record<
  Exclude<IntegrationConnectionState, 'disconnected'>,
  { readonly label: string; readonly className: string }
> = {
  connected: {
    label: 'Terhubung',
    className:
      'border-success-border bg-success-soft text-success-soft-foreground',
  },
  needs_reconnect: {
    label: 'Perlu hubungkan ulang',
    className:
      'border-destructive-border bg-destructive-soft text-destructive-soft-foreground',
  },
  coming_soon: {
    label: 'Segera hadir',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
  unavailable: {
    label: 'Belum aktif',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
};

export function IntegrationCard({
  item,
  state,
  subtitle = null,
  onSelect,
}: IntegrationCardProps) {
  const badge = state === 'disconnected' ? null : BADGE_CONFIG[state];

  return (
    <article
      className={cn(
        'group relative flex min-h-20 items-center gap-3.5 rounded-xl border border-border bg-card p-4 transition-colors duration-150 ease-in-out hover:border-foreground/20 motion-reduce:transition-none',
        state === 'coming_soon' && 'opacity-80',
      )}
    >
      <IntegrationIcon id={item.id} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
            <button
              type="button"
              onClick={() => onSelect(item)}
              className="cursor-pointer text-left outline-none transition-colors duration-150 group-hover:text-primary after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset motion-reduce:transition-none"
            >
              {item.name}
            </button>
          </h3>
          {badge !== null ? (
            <Badge variant="outline" className={cn('shrink-0 text-[11px]', badge.className)}>
              {badge.label}
            </Badge>
          ) : null}
        </div>
        <p className="line-clamp-1 text-xs text-muted-foreground">
          {subtitle !== null && subtitle !== '' ? subtitle : item.shortDescription}
        </p>
      </div>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none"
      />
    </article>
  );
}
