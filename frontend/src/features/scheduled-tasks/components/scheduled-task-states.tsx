import { BotIcon, PlusIcon } from 'lucide-react';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

export function ScheduledTasksLoadingSkeleton() {
  return (
    <ListStack aria-busy="true" aria-label="Memuat daftar jadwal">
      {[0, 1, 2].map((index) => (
        <ListItemCard as="div" interactive={false} key={index} className="p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-44 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-72 max-w-full motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-28 motion-reduce:animate-none" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-24 rounded-md motion-reduce:animate-none" />
              <Skeleton className="h-9 w-20 rounded-md motion-reduce:animate-none" />
              <Skeleton className="h-9 w-9 rounded-md motion-reduce:animate-none" />
            </div>
          </div>
        </ListItemCard>
      ))}
    </ListStack>
  );
}

export interface ScheduledTasksEmptyStateProps {
  readonly isFiltered: boolean;
  readonly onResetFilter: () => void;
  readonly onCreateNew: () => void;
}

export function ScheduledTasksEmptyState({
  isFiltered,
  onResetFilter,
  onCreateNew,
}: ScheduledTasksEmptyStateProps) {
  return (
    <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BotIcon />
        </EmptyMedia>
        <EmptyTitle>
          {isFiltered ? 'Tidak ada jadwal di filter ini' : 'Belum ada jadwal otomatis'}
        </EmptyTitle>
        <EmptyDescription>
          {isFiltered
            ? 'Ubah filter status untuk melihat jadwal lain di workspace ini.'
            : 'Atur agen AI untuk memeriksa stok, merangkum penjualan, atau menyiapkan draf aksi secara berkala. Semua usulan tetap menunggu persetujuan Anda.'}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="gap-2 sm:flex-row sm:justify-center">
        {isFiltered ? (
          <Button type="button" variant="outline" onClick={onResetFilter} className="min-h-11 cursor-pointer sm:min-h-9">
            Reset filter
          </Button>
        ) : (
          <Button type="button" onClick={onCreateNew} className="min-h-11 cursor-pointer sm:min-h-9">
            <PlusIcon className="mr-1.5 size-4" />
            Jadwal Baru
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
