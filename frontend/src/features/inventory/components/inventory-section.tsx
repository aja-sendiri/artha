import { useCallback, useState, type ComponentType, type ReactNode } from 'react';
import { SearchIcon, XIcon, type LucideIcon } from 'lucide-react';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { ListPagination } from '@/components/custom/list-pagination';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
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
import { InventoryLoadingSkeleton } from '@/features/inventory/components/inventory-loading-skeleton';
import { useInventoryList, type LoadInventory } from '@/features/inventory/hooks/useInventoryList';
import type { InventoryPageLimit } from '@/features/inventory/hooks/useInventoryUrlState';
import { formatAmount, matchesSearch } from '@/features/inventory/utils/inventory-format';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  STANDARD_PAGE_LIMITS,
  slicePageItems,
  useSyncClampedPage,
} from '@/lib/url-state';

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
  readonly createTrigger?: number;
  readonly searchQuery?: string;
  readonly onSearchQueryChange?: (nextQuery: string, immediate?: boolean) => void;
  readonly page?: number;
  readonly limit?: InventoryPageLimit;
  readonly onPageChange?: (nextPage: number) => void;
  readonly onLimitChange?: (nextLimit: InventoryPageLimit) => void;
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
  createTrigger = 0,
  searchQuery,
  onSearchQueryChange,
  page,
  limit,
  onPageChange,
  onLimitChange,
}: InventorySectionProps<T>) {
  const { items, isLoading, error, reload } = useInventoryList(workspaceId, load);
  const [localQuery, setLocalQuery] = useState('');
  const [localPage, setLocalPage] = useState(DEFAULT_PAGE);
  const [localLimit, setLocalLimit] = useState<InventoryPageLimit>(DEFAULT_LIMIT);
  const [editing, setEditing] = useState<{ readonly item: T | null } | null>(null);
  const [handledCreateTrigger, setHandledCreateTrigger] = useState(createTrigger);
  if (createTrigger !== handledCreateTrigger) {
    setHandledCreateTrigger(createTrigger);
    setEditing({ item: null });
  }
  const isSearchControlled = searchQuery !== undefined && onSearchQueryChange !== undefined;
  const isPageControlled =
    page !== undefined &&
    limit !== undefined &&
    onPageChange !== undefined &&
    onLimitChange !== undefined;
  const query = isSearchControlled ? searchQuery : localQuery;
  const activePage = isPageControlled ? page : localPage;
  const activeLimit = isPageControlled ? limit : localLimit;
  const visible = (items ?? []).filter((item) => matchesSearch(query, getSearchValues(item)));
  const syncPage = useCallback(
    (nextPage: number) => {
      if (onPageChange !== undefined) {
        onPageChange(nextPage);
      }
    },
    [onPageChange],
  );
  const safePage = useSyncClampedPage({
    page: activePage,
    limit: activeLimit,
    total: visible.length,
    ready: isPageControlled && items !== null && !isLoading && error === null,
    onSyncPage: syncPage,
  });
  const pagedItems = slicePageItems(visible, safePage, activeLimit);
  const showSkeleton = items === null && error === null && isLoading;

  function handleQueryChange(nextQuery: string, immediate = false): void {
    if (isSearchControlled) {
      onSearchQueryChange(nextQuery, immediate);
      return;
    }
    setLocalQuery(nextQuery);
    setLocalPage(DEFAULT_PAGE);
  }

  function handlePageChange(nextPage: number): void {
    if (isPageControlled) {
      onPageChange(nextPage);
      return;
    }
    setLocalPage(Math.max(DEFAULT_PAGE, Math.trunc(nextPage)));
  }

  function handleLimitChange(nextLimit: InventoryPageLimit): void {
    if (isPageControlled) {
      onLimitChange(nextLimit);
      return;
    }
    setLocalLimit(nextLimit);
    setLocalPage(DEFAULT_PAGE);
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <div className="relative w-full">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          placeholder={`Cari ${noun}...`}
          aria-label={`Cari ${noun}`}
          className="min-h-11 pr-11 pl-9 sm:min-h-9 sm:pr-9"
        />
        {query !== '' ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Hapus pencarian ${noun}`}
            onClick={() => handleQueryChange('', true)}
            className="absolute top-1/2 right-1 size-11 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground sm:size-7"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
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

      {showSkeleton ? <InventoryLoadingSkeleton noun={noun} /> : null}

      {items !== null && !showSkeleton && visible.length === 0 ? (
        <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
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
          {items.length > 0 && query.trim() !== '' ? (
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleQueryChange('', true)}
                className="min-h-11 cursor-pointer sm:min-h-9"
              >
                Reset pencarian
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : null}

      {pagedItems.length > 0 ? (
        <>
          <ListStack as="ul">
            {pagedItems.map((item) => (
              <ListItemCard as="li" key={item.id}>
                <button
                  type="button"
                  onClick={() => setEditing({ item })}
                  className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-4 rounded-xl px-4 py-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset motion-reduce:transition-none"
                >
                  <span className="sr-only">Edit </span>
                  {renderRow(item)}
                </button>
              </ListItemCard>
            ))}
          </ListStack>
          <ListPagination
            total={visible.length}
            page={safePage}
            limit={activeLimit}
            limits={STANDARD_PAGE_LIMITS}
            itemLabel={noun}
            ariaLabel={`Navigasi halaman ${noun}`}
            onPageChange={handlePageChange}
            onLimitChange={handleLimitChange}
          />
        </>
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
