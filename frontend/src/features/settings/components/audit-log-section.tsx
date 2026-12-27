import { RefreshCwIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AuditLogRow } from '@/features/settings/components/audit-log-row';
import { useAuditLogs } from '@/features/settings/hooks/useAuditLogs';
import { useWorkspace } from '@/features/workspaces';

function AuditLogSkeleton() {
  return (
    <ul
      className="divide-y divide-border rounded-lg border border-border"
      aria-busy="true"
      aria-label="Memuat audit log"
    >
      {[0, 1, 2].map((index) => (
        <li key={index} className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
            <Skeleton className="h-3 w-28 rounded-sm motion-reduce:animate-none" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function AuditLogList({ workspaceId }: { readonly workspaceId: string }) {
  const { items, error, loadingMore, canLoadMore, retry, loadMore } = useAuditLogs(workspaceId);

  if (error !== null) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat riwayat</AlertTitle>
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
    );
  }

  if (items === null) {
    return <AuditLogSkeleton />;
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        <p>Belum ada riwayat. Keputusan Anda atas draf Artha akan tercatat di sini.</p>
        <Button asChild variant="outline" className="min-h-11 sm:min-h-9">
          <Link to="/approvals">Buka Persetujuan</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {items.map((item) => (
          <AuditLogRow key={item.id} item={item} />
        ))}
      </ul>
      {canLoadMore || loadingMore ? (
        <Button
          type="button"
          variant="outline"
          disabled={loadingMore}
          onClick={loadMore}
          className="min-h-11 self-center sm:min-h-9"
        >
          {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
        </Button>
      ) : null}
    </div>
  );
}

export function AuditLogSection() {
  const { activeWorkspaceId } = useWorkspace();

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <em>Audit Log</em>
        </CardTitle>
        <CardDescription>
          Persetujuan draf, pengiriman email, stok, kontak, berkas, dan koneksi akun di <em>workspace</em> aktif.
          Menampilkan hingga 100 aktivitas terbaru.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {activeWorkspaceId === null ? (
          <AuditLogSkeleton />
        ) : (
          <AuditLogList key={activeWorkspaceId} workspaceId={activeWorkspaceId} />
        )}
      </CardContent>
    </Card>
  );
}
