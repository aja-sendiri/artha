import {
  FileArchiveIcon,
  FileImageIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ContextSourceType } from '@/features/chat/types/schema';

const SOURCE_ICONS: Record<ContextSourceType, LucideIcon> = {
  xlsx: FileSpreadsheetIcon,
  pdf: FileTextIcon,
  image: FileImageIcon,
  zip: FileArchiveIcon,
  chat_text: FileTextIcon,
};

export function FileSourceIcon({ sourceType }: { readonly sourceType: ContextSourceType }) {
  const Icon = SOURCE_ICONS[sourceType];
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-accent-foreground">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}
