import { useState } from 'react';
import { RefreshCwIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { ListItemCard, ListStack } from '@/components/custom/list-item-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { isManualOnlyExternalActionType } from '@/features/approvals/types/schema';
import {
  formatTimestampId,
  resolveCanonicalActionLabel,
} from '@/features/approvals/utils/approval-formatters';
import { deleteChatPolicy } from '@/features/chat/api/deleteChatPolicy';
import { useChatPolicies } from '@/features/chat/hooks/useChatPolicies';
import { useWorkspace } from '@/features/workspaces';

export function WorkspacePoliciesSection() {
  const { activeWorkspaceId } = useWorkspace();
  const { policies, loading, error, refresh } =
    useChatPolicies(activeWorkspaceId);
  const [confirmActionType, setConfirmActionType] = useState<string | null>(null);
  const [revokingActionType, setRevokingActionType] = useState<string | null>(null);

  const visiblePolicies = policies.filter(
    (item) => !isManualOnlyExternalActionType(item.action_type),
  );

  const handleConfirmRevoke = async () => {
    if (confirmActionType === null || activeWorkspaceId === null || revokingActionType !== null) {
      return;
    }
    const target = confirmActionType;
    setConfirmActionType(null);
    setRevokingActionType(target);
    try {
      await deleteChatPolicy({
        actionType: target,
        workspaceId: activeWorkspaceId,
      });
      toast.success('Izin otomatis dicabut', {
        description: `${resolveCanonicalActionLabel(target)} akan kembali meminta persetujuan manual.`,
      });
      await refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal mencabut izin otomatis.');
    } finally {
      setRevokingActionType(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
              Izin Otomatis Agen
            </CardTitle>
            <CardDescription>
              Jenis aksi yang Anda izinkan berjalan otomatis di mode Otomatis. Aksi Google Workspace dan Google Calendar selalu meminta persetujuan manual.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={activeWorkspaceId === null || loading}
            onClick={() => void refresh()}
            aria-label="Muat ulang daftar izin otomatis"
            className="size-11 shrink-0 cursor-pointer disabled:cursor-not-allowed sm:size-9"
          >
            <RefreshCwIcon
              className={`size-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {loading ? (
          <div className="flex flex-col gap-2" role="status" aria-busy="true">
            <span className="sr-only">Memuat izin otomatis</span>
            <Skeleton className="h-14 w-full rounded-lg motion-reduce:animate-none" />
            <Skeleton className="h-14 w-full rounded-lg motion-reduce:animate-none" />
          </div>
        ) : error !== null ? (
          <Alert variant="destructive">
            <AlertTitle>Gagal memuat izin otomatis</AlertTitle>
            <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
                className="min-h-11 cursor-pointer sm:min-h-8"
              >
                Muat ulang
              </Button>
            </AlertDescription>
          </Alert>
        ) : visiblePolicies.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
            Belum ada izin otomatis aktif. Semua draf aksi akan menunggu persetujuan manual Anda.
          </p>
        ) : (
          <ListStack as="ul">
            {visiblePolicies.map((policy) => {
              const label = resolveCanonicalActionLabel(policy.action_type);
              const isRevoking = revokingActionType === policy.action_type;
              return (
                <ListItemCard
                  as="li"
                  interactive={false}
                  key={policy.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{label}</span>
                      <Badge variant="secondary" className="text-[11px]">
                        Selalu izinkan
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Diaktifkan {formatTimestampId(policy.updated_at)}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revokingActionType !== null}
                    onClick={() => setConfirmActionType(policy.action_type)}
                    className="min-h-11 shrink-0 cursor-pointer gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed sm:min-h-8"
                  >
                    <Trash2Icon className="size-3.5" aria-hidden="true" />
                    {isRevoking ? 'Mencabut...' : 'Cabut izin'}
                  </Button>
                </ListItemCard>
              );
            })}
          </ListStack>
        )}
      </CardContent>

      <ConfirmActionDialog
        open={confirmActionType !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmActionType(null);
        }}
        title="Cabut izin otomatis?"
        description={
          confirmActionType !== null
            ? `Aksi "${resolveCanonicalActionLabel(confirmActionType)}" akan kembali meminta persetujuan manual sebelum dijalankan.`
            : ''
        }
        confirmLabel="Cabut izin"
        variant="destructive"
        onConfirm={() => void handleConfirmRevoke()}
      />
    </Card>
  );
}
