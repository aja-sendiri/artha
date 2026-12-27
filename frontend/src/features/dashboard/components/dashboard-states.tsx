import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DashboardQuickActions } from '@/features/dashboard/components/dashboard-quick-actions';
import { DashboardWidgetFrame } from '@/features/dashboard/components/dashboard-widget-frame';

const KPI_STATIC_TITLES = [
  'Menunggu Persetujuan',
  'Aksi Selesai',
  'Berkas Tersimpan',
  'Percakapan AI',
] as const;

const DRAFT_SKELETON_ROWS = [0, 1] as const;
const ACTIVITY_SKELETON_ROWS = [0, 1, 2] as const;

export function DashboardLoadingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat ringkasan dashboard" className="flex flex-col gap-3.5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-3.5">
        {KPI_STATIC_TITLES.map((title) => (
          <DashboardWidgetFrame key={title} className="min-h-36 md:h-[266px]">
            <div className="flex h-full flex-col gap-2.5 p-3 md:p-4">
              <div className="flex flex-col gap-1.5">
                <span className="truncate text-xs font-medium text-muted-foreground">{title}</span>
                <div className="flex items-center gap-2 py-0.5">
                  <Skeleton className="h-6 w-12 rounded-md motion-reduce:animate-none md:h-7 md:w-16" />
                  <Skeleton className="h-3.5 w-10 rounded-md motion-reduce:animate-none" />
                </div>
              </div>
              <Skeleton className="h-16 w-full flex-none rounded-lg motion-reduce:animate-none md:min-h-18 md:flex-1" />
            </div>
          </DashboardWidgetFrame>
        ))}
      </div>

      <DashboardQuickActions />

      <div className="grid gap-3.5 md:grid-cols-2">
        <DashboardWidgetFrame className="min-h-56 md:h-[266px]">
          <div className="flex h-full flex-col gap-3 p-3 md:p-4">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-foreground">Perlu Persetujuan</h2>
              <p className="truncate text-xs text-muted-foreground">
                Usulan terbaru yang menunggu keputusan Anda.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {DRAFT_SKELETON_ROWS.map((row) => (
                <div
                  key={row}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border bg-background/50 p-3"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton className="h-4 w-3/5 rounded-sm motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-2/5 rounded-sm motion-reduce:animate-none" />
                  </div>
                  <Skeleton className="h-3.5 w-20 shrink-0 rounded-sm motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          </div>
        </DashboardWidgetFrame>

        <DashboardWidgetFrame className="min-h-56 md:h-[266px]">
          <div className="flex h-full flex-col gap-3 p-3 md:p-4">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-foreground">Aktivitas Terbaru</h2>
              <p className="truncate text-xs text-muted-foreground">
                Riwayat kejadian operasional pada workspace aktif.
              </p>
            </div>
            <ul className="divide-y divide-border">
              {ACTIVITY_SKELETON_ROWS.map((row) => (
                <li key={row} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-1">
                  <Skeleton className="size-8 shrink-0 rounded-md motion-reduce:animate-none" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-3/5 rounded-sm motion-reduce:animate-none" />
                    <Skeleton className="h-2.5 w-20 rounded-sm motion-reduce:animate-none" />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </DashboardWidgetFrame>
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
      <AlertDescription className="text-red-800 dark:text-red-200">{message}</AlertDescription>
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
