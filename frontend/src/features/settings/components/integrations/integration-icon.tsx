import { BellRingIcon } from 'lucide-react';
import gmailIcon from '@/assets/integrations/gmail.svg';
import googleCalendarIcon from '@/assets/integrations/google-calendar.svg';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleDriveIcon from '@/assets/integrations/google-drive.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import type { IntegrationId } from '@/features/settings/components/integrations/integrations-catalog';
import { cn } from '@/lib/utils';

export interface IntegrationIconProps {
  readonly id: IntegrationId;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly className?: string;
}

const CONTAINER_SIZES = {
  sm: 'size-8 rounded-lg p-1.5',
  md: 'size-10 rounded-lg p-2',
  lg: 'size-12 rounded-xl p-2.5',
} as const;

const IMAGE_SIZES = {
  sm: 'size-5',
  md: 'size-6',
  lg: 'size-7',
} as const;

const ICON_SOURCES: Partial<Record<IntegrationId, { readonly src: string; readonly alt: string }>> = {
  gmail: { src: gmailIcon, alt: 'Gmail' },
  'google-workspace': { src: googleDriveIcon, alt: 'Google Drive' },
  'google-calendar': { src: googleCalendarIcon, alt: 'Google Calendar' },
};

export function IntegrationIcon({ id, size = 'md', className }: IntegrationIconProps) {
  const source = ICON_SOURCES[id];

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center border border-border bg-card shadow-2xs',
        CONTAINER_SIZES[size],
        className,
      )}
    >
      {source !== undefined ? (
        <img
          src={source.src}
          alt={source.alt}
          className={cn('object-contain', IMAGE_SIZES[size])}
        />
      ) : (
        <BellRingIcon className={cn('text-primary', IMAGE_SIZES[size])} aria-hidden="true" />
      )}
    </span>
  );
}

export function GoogleWorkspaceProductIcons() {
  const products = [
    { src: googleDriveIcon, label: 'Google Drive' },
    { src: googleSheetsIcon, label: 'Google Sheets' },
    { src: googleDocsIcon, label: 'Google Docs' },
  ] as const;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {products.map((product) => (
        <span
          key={product.label}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground"
        >
          <img src={product.src} alt="" aria-hidden="true" className="size-4 object-contain" />
          <span>{product.label}</span>
        </span>
      ))}
    </div>
  );
}
