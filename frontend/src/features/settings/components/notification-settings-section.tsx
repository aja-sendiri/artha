import { RefreshCwIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useEmailPreference } from '@/features/settings/hooks/useEmailPreference';

export function NotificationSettingsSection() {
  const { enabled, error, busy, retry, change } = useEmailPreference();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preferensi Notifikasi</CardTitle>
        <CardDescription>Atur cara Artha memberi kabar kepada Anda.</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 sm:px-4 sm:py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">Di dalam aplikasi</span>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Hasil persetujuan selalu muncul di halaman Notifikasi.
            </p>
          </div>
          <Badge
            variant="outline"
            className="shrink-0 border-emerald-200 bg-emerald-50 whitespace-nowrap text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            Aktif
          </Badge>
        </div>

        {error !== null ? (
          <Alert variant="destructive">
            <AlertTitle>Gagal memuat preferensi email</AlertTitle>
            <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                onClick={retry}
                className="min-h-11 sm:min-h-8"
              >
                <RefreshCwIcon className="size-4" />
                <span>Muat ulang</span>
              </Button>
            </AlertDescription>
          </Alert>
        ) : enabled === null ? (
          <div
            aria-busy="true"
            className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 sm:px-4 sm:py-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">Email</span>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Kirim kabar ke email akun Anda saat email ke pemasok atau pelanggan terkirim.
              </p>
            </div>
            <Skeleton
              aria-hidden="true"
              className="h-[25px] w-[45px] shrink-0 rounded-full motion-reduce:animate-none"
            />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 sm:px-4 sm:py-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <label
                htmlFor="notify-email"
                className={
                  busy
                    ? 'cursor-not-allowed text-sm font-medium text-foreground'
                    : 'cursor-pointer text-sm font-medium text-foreground'
                }
              >
                Email
              </label>
              <p
                id="notify-email-description"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                Kirim kabar ke email akun Anda saat email ke pemasok atau pelanggan terkirim.
              </p>
            </div>
            <Switch
              id="notify-email"
              aria-describedby="notify-email-description"
              checked={enabled}
              disabled={busy}
              onCheckedChange={change}
              className="shrink-0"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
