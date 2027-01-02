import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const DEFAULT_CHAT_SUGGESTIONS: readonly string[] = [
  'Cek produk dengan stok menipis',
  'Ringkas draf yang menunggu persetujuan',
  'Buat draf purchase order dari daftar harga',
  'Cek email masuk terbaru di Gmail',
  'Buat rencana rekap penjualan mingguan',
];

export interface ChatSuggestionsProps {
  readonly onSelect: (prompt: string) => void;
  readonly disabled?: boolean;
  readonly suggestions?: readonly string[];
  readonly className?: string;
}

export function ChatSuggestions({
  onSelect,
  disabled = false,
  suggestions = DEFAULT_CHAT_SUGGESTIONS,
  className,
}: ChatSuggestionsProps) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Saran perintah cepat"
      className={cn('w-full min-w-0', className)}
    >
      <div className="flex w-full min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain py-1 scroll-fade-x no-scrollbar">
        {suggestions.map((prompt) => (
          <Button
            key={prompt}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onSelect(prompt)}
            className="min-h-11 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-normal whitespace-nowrap text-foreground disabled:pointer-events-auto disabled:cursor-not-allowed sm:min-h-8"
          >
            {prompt}
          </Button>
        ))}
      </div>
    </div>
  );
}
