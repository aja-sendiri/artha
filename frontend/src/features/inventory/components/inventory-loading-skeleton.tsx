import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { Skeleton } from '@/components/ui/skeleton';

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;

export function InventoryLoadingSkeleton({ noun }: { readonly noun: 'produk' | 'kontak' }) {
  return (
    <ListStack aria-busy="true" aria-label={`Memuat ${noun}`}>
      {SKELETON_ROWS.map((index) => (
        <ListItemCard
          as="div"
          interactive={false}
          key={index}
          className="flex min-h-16 items-center justify-between gap-4 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5 max-w-48 rounded-sm motion-reduce:animate-none" />
            <Skeleton className="h-3 w-3/5 max-w-64 rounded-sm motion-reduce:animate-none" />
          </div>
          {noun === 'produk' ? (
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <Skeleton className="h-4 w-16 rounded-sm motion-reduce:animate-none" />
              {index === 0 || index === 3 ? (
                <Skeleton className="h-5 w-24 rounded-full motion-reduce:animate-none" />
              ) : null}
            </div>
          ) : (
            <Skeleton className="h-5 w-20 shrink-0 rounded-full motion-reduce:animate-none" />
          )}
        </ListItemCard>
      ))}
    </ListStack>
  );
}
