import { useState, type ComponentType, type ReactNode } from 'react';
import { PlusIcon, SearchIcon, type LucideIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useInventoryList, type LoadInventory } from '@/features/inventory/hooks/useInventoryList';
import { formatAmount, matchesSearch } from '@/features/inventory/utils/inventory-format';

const MAX_ITEMS = 1000;

export interface InventoryFormSlotProps<T> {
  readonly item: T | null;
  readonly workspaceId: string;
  readonly onSaved: () => void;
  readonly onConflict: () => void;
  readonly onCancel: () => void;
}

export interface InventorySectionProps<T> {
  readonly workspaceId: string;
  readonly noun: 'produk' | 'kontak';
  readonly icon: LucideIcon;
  readonly emptyDescription: string;
  readonly formDescription: string;
  readonly load: LoadInventory<T>;
  readonly getSearchValues: (item: T) => readonly (string | null)[];
  readonly renderRow: (item: T) => ReactNode;
  readonly Form: ComponentType<InventoryFormSlotProps<T>>;
}

export function InventorySection<T extends { readonly id: string; readonly name: string }>({
  workspaceId,
  noun,
  icon: Icon,
  emptyDescription,
  formDescription,
  load,
  getSearchValues,
  renderRow,
  Form,
}: InventorySectionProps<T>) {
  const { items, error, reload } = useInventoryList(workspaceId, load);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ readonly item: T | null } | null>(null);
  const visible = (items ?? []).filter((item) => matchesSearch(query, getSearchValues(item)));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:max-w-xs">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Cari ${noun}...`}
            aria-label={`Cari ${noun}`}
            className="min-h-11 pl-9 sm:min-h-9"
          />
        </div>
        <Button
          type="button"
          onClick={() => setEditing({ item: null })}
          className="min-h-11 w-full cursor-pointer sm:min-h-9 sm:w-auto"
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          Tambah {noun}
        </Button>
      </div>

      {error !== null ? (
        <Alert
          variant="destructive"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <AlertDescription>{error}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            onClick={reload}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            Coba lagi
          </Button>
        </Alert>
      ) : null}

      {items === null && error === null ? (
        <div
          aria-busy="true"
          aria-label={`Memuat ${noun}`}
          className="divide-y divide-border rounded-xl border border-border bg-card"
        >
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
              <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
              <Skeleton className="h-4 w-16 rounded-sm motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : null}

      {items !== null && visible.length === 0 ? (
        <Empty className="rounded-xl border border-dashed border-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {items.length === 0 ? `Belum ada ${noun}` : `Tidak ada ${noun} yang cocok`}
            </EmptyTitle>
            <EmptyDescription>
              {items.length === 0 ? emptyDescription : 'Coba kata kunci lain.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {visible.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {visible.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setEditing({ item })}
                className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left outline-none hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <span className="sr-only">Edit </span>
                {renderRow(item)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {items !== null && items.length >= MAX_ITEMS ? (
        <p className="text-center text-xs text-muted-foreground">
          Hanya {formatAmount(MAX_ITEMS)} {noun} pertama yang ditampilkan.
        </p>
      ) : null}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="w-full gap-0 sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {editing?.item == null ? `Tambah ${noun}` : `Edit ${noun}`}
            </SheetTitle>
            <SheetDescription>{formDescription}</SheetDescription>
          </SheetHeader>
          {editing !== null ? (
            <Form
              item={editing.item}
              workspaceId={workspaceId}
              onSaved={() => {
                setEditing(null);
                reload();
              }}
              onConflict={reload}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
