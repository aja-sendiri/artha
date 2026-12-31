import { WrenchIcon } from 'lucide-react';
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

export function SkillsLoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat daftar skill">
      <ListStack className="md:hidden">
        {[0, 1, 2, 3].map((index) => (
          <ListItemCard
            as="div"
            interactive={false}
            key={index}
            className="flex min-h-16 items-center gap-3 px-4 py-3.5"
          >
            <Skeleton className="size-10 shrink-0 rounded-lg motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
              <Skeleton className="h-3 w-3/4 rounded-sm motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-6 w-10 shrink-0 rounded-full motion-reduce:animate-none" />
          </ListItemCard>
        ))}
      </ListStack>
      <div className="hidden grid-cols-2 gap-4 md:grid lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div
            key={index}
            className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-lg motion-reduce:animate-none" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-1/2 rounded-sm motion-reduce:animate-none" />
                <Skeleton className="h-3 w-1/4 rounded-sm motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-6 w-10 shrink-0 rounded-full motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-3.5 w-full rounded-sm motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SkillsEmptyStateProps {
  readonly hasActiveFilter: boolean;
  readonly onResetFilters: () => void;
}

export function SkillsEmptyState({
  hasActiveFilter,
  onResetFilters,
}: SkillsEmptyStateProps) {
  return (
    <Empty className="min-h-64 rounded-xl border border-dashed border-border bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <WrenchIcon className="size-5" aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          {hasActiveFilter ? 'Tidak ada skill yang cocok' : 'Belum ada skill'}
        </EmptyTitle>
        <EmptyDescription>
          {hasActiveFilter
            ? 'Coba ubah filter atau kata kunci pencarian.'
            : 'Tambahkan skill pertama untuk memandu respons Artha AI di workspace ini.'}
        </EmptyDescription>
      </EmptyHeader>
      {hasActiveFilter ? (
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            onClick={onResetFilters}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            Reset filter
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
