import { BotIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function ScheduledTasksLoadingSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat daftar jadwal">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="rounded-xl border border-border bg-card p-4 shadow-xs"
        >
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
        </div>
      ))}
    </div>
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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <BotIcon className="size-6" />
      </div>
      <h2 className="text-base font-semibold text-foreground">
        {isFiltered ? 'Tidak ada jadwal di filter ini' : 'Belum ada jadwal otomatis'}
      </h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        {isFiltered
          ? 'Ubah filter status untuk melihat jadwal lain di workspace ini.'
          : 'Atur agen AI untuk memeriksa stok, merangkum penjualan, atau menyiapkan draf aksi secara berkala. Semua usulan tetap menunggu persetujuan Anda.'}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {isFiltered ? (
          <Button type="button" variant="outline" onClick={onResetFilter} className="min-h-11 cursor-pointer md:min-h-9">
            Reset filter
          </Button>
        ) : (
          <Button type="button" onClick={onCreateNew} className="min-h-11 cursor-pointer md:min-h-9">
            <PlusIcon className="mr-1.5 size-4" />
            Jadwal Baru
          </Button>
        )}
      </div>
    </div>
  );
}
