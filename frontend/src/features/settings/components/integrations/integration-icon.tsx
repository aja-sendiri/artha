import { WebhookIcon } from 'lucide-react';
import gmailIcon from '@/assets/integrations/gmail.svg';
import googleCalendarIcon from '@/assets/integrations/google-calendar.svg';
import googleDocsIcon from '@/assets/integrations/google-docs.svg';
import googleDriveIcon from '@/assets/integrations/google-drive.svg';
import googleSheetsIcon from '@/assets/integrations/google-sheets.svg';
import telegramIcon from '@/assets/integrations/telegram.svg';
import type {
  GoogleWorkspaceProductId,
  IntegrationId,
} from '@/features/settings/components/integrations/integrations-catalog';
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
  'google-workspace': { src: googleDriveIcon, alt: 'Google Workspace' },
  'google-calendar': { src: googleCalendarIcon, alt: 'Google Calendar' },
  telegram: { src: telegramIcon, alt: 'Telegram' },
};

const WORKSPACE_PRODUCT_ICONS: Record<
  GoogleWorkspaceProductId,
  { readonly src: string; readonly alt: string }
> = {
  drive: { src: googleDriveIcon, alt: 'Google Drive' },
  sheets: { src: googleSheetsIcon, alt: 'Google Sheets' },
  docs: { src: googleDocsIcon, alt: 'Google Docs' },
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
        <WebhookIcon className={cn('text-primary', IMAGE_SIZES[size])} aria-hidden="true" />
      )}
    </span>
  );
}

export function GoogleWorkspaceProductIcon({
  productId,
  size = 'md',
  className,
}: {
  readonly productId: GoogleWorkspaceProductId;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly className?: string;
}) {
  const source = WORKSPACE_PRODUCT_ICONS[productId];
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center border border-border bg-card shadow-2xs',
        CONTAINER_SIZES[size],
        className,
      )}
    >
      <img
        src={source.src}
        alt={source.alt}
        className={cn('object-contain', IMAGE_SIZES[size])}
      />
    </span>
  );
}

export function GoogleWorkspaceMiniIcons({ className }: { readonly className?: string }) {
  const products = ['drive', 'sheets', 'docs'] as const;
  return (
    <span className={cn('inline-flex items-center gap-1', className)} aria-hidden="true">
      {products.map((productId) => (
        <img
          key={productId}
          src={WORKSPACE_PRODUCT_ICONS[productId].src}
          alt=""
          className="size-3.5 object-contain"
        />
      ))}
    </span>
  );
}
