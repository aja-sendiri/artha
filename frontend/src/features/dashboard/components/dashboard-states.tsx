import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const KPI_SKELETON_SLOTS = [0, 1, 2, 3] as const;
const LOWER_SKELETON_SLOTS = [0, 1] as const;

export function DashboardLoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat ringkasan dashboard" className="flex flex-col gap-3.5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-3.5">
        {KPI_SKELETON_SLOTS.map((slot) => (
          <Skeleton
            key={slot}
            className="min-h-36 rounded-xl motion-reduce:animate-none md:h-[266px]"
          />
        ))}
      </div>

      <Skeleton className="h-[126px] w-full rounded-xl motion-reduce:animate-none" />

      <div className="grid gap-3.5 md:grid-cols-2">
        {LOWER_SKELETON_SLOTS.map((slot) => (
          <Skeleton
            key={slot}
            className="min-h-56 rounded-xl motion-reduce:animate-none md:h-[266px]"
          />
        ))}
      </div>
    </div>
  );
}

export interface DashboardErrorAlertProps {
  readonly message: string;
  readonly onRetry: () => void;
}

export function DashboardErrorAlert({ message, onRetry }: DashboardErrorAlertProps) {
  return (
    <Alert
      variant="destructive"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-destructive/30 bg-destructive/10 px-4 py-3"
    >
      <AlertDescription className="text-destructive-soft-foreground">{message}</AlertDescription>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="min-h-11 cursor-pointer sm:min-h-9"
      >
        Coba lagi
      </Button>
    </Alert>
  );
}
