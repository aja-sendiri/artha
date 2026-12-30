import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CopyIcon,
  FolderOpenIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { DetailGrid, DetailItem } from '@/components/custom/detail-item';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { IntegrationConnectionState } from '@/features/settings/components/integrations/integration-card';
import {
  GoogleWorkspaceProductIcons,
  IntegrationIcon,
} from '@/features/settings/components/integrations/integration-icon';
import type { IntegrationCatalogItem } from '@/features/settings/components/integrations/integrations-catalog';
import { cn } from '@/lib/utils';

export interface IntegrationDetailSheetProps {
  readonly item: IntegrationCatalogItem | null;
  readonly state: IntegrationConnectionState;
  readonly email: string | null;
  readonly lastError: string | null;
  readonly configured: boolean;
  readonly loadError: string | null;
  readonly busy: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConnect: () => void;
  readonly onDisconnect: () => void;
  readonly onRetry: () => void;
}

const STATUS_BADGE: Record<
  IntegrationConnectionState,
  { readonly label: string; readonly className: string }
> = {
  connected: {
    label: 'Terhubung',
    className:
      'border-success-border bg-success-soft text-success-soft-foreground',
  },
  needs_reconnect: {
    label: 'Perlu hubungkan ulang',
    className:
      'border-destructive-border bg-destructive-soft text-destructive-soft-foreground',
  },
  disconnected: {
    label: 'Belum terhubung',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
  coming_soon: {
    label: 'Segera hadir',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
  unavailable: {
    label: 'Belum dikonfigurasi',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
};

export function IntegrationDetailSheet({
  item,
  state,
  email,
  lastError,
  configured,
  loadError,
  busy,
  onOpenChange,
  onConnect,
  onDisconnect,
  onRetry,
}: IntegrationDetailSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleCopyPrompt(prompt: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success('Contoh prompt disalin', {
        description: 'Tempel di Chat AI untuk langsung mencobanya.',
      });
    } catch {
      toast.error('Gagal menyalin contoh prompt.');
    }
  }

  const connected = state === 'connected' || state === 'needs_reconnect';
  const badge = STATUS_BADGE[state];

  return (
    <>
      <Sheet open={item !== null} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
          {item !== null ? (
            <>
              <SheetHeader className="border-b border-border pb-4">
                <div className="flex items-start gap-3.5 pr-8">
                  <IntegrationIcon id={item.id} size="lg" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="text-lg">{item.name}</SheetTitle>
                      <Badge variant="outline" className={cn('text-xs', badge.className)}>
                        {badge.label}
                      </Badge>
                    </div>
                    <SheetDescription>
                      Oleh {item.provider} · {item.category}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
                {loadError !== null ? (
                  <Alert variant="destructive">
                    <AlertTitle>Gagal memuat status integrasi</AlertTitle>
                    <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span>{loadError}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onRetry}
                        className="min-h-11 shrink-0 cursor-pointer sm:min-h-8"
                      >
                        Muat ulang
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                {connected && state === 'needs_reconnect' ? (
                  <Alert variant="destructive">
                    <AlertTriangleIcon className="size-4" aria-hidden="true" />
                    <AlertTitle>Koneksi perlu diperbarui</AlertTitle>
                    <AlertDescription>
                      {lastError ??
                        'Izin akses terputus atau perlu diperbarui. Klik Hubungkan ulang agar kembali aktif.'}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <section className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed text-foreground">{item.fullDescription}</p>
                  {item.id === 'google-workspace' ? <GoogleWorkspaceProductIcons /> : null}
                </section>

                <section className="flex flex-col gap-2.5">
                  <h3 className="text-sm font-medium text-foreground">
                    Dengan {item.name}, Artha dapat
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {item.capabilities.map((capability) => (
                      <li
                        key={capability}
                        className="flex items-start gap-2.5 text-sm text-muted-foreground"
                      >
                        <CheckCircle2Icon
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-primary"
                        />
                        <span>{capability}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                {item.examplePrompts.length > 0 ? (
                  <section className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-medium text-foreground">Coba minta di Chat AI</h3>
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="h-8 cursor-pointer px-2 text-xs text-primary"
                      >
                        <Link to="/chat">
                          <MessageSquareIcon className="size-3.5" aria-hidden="true" />
                          Buka Chat AI
                        </Link>
                      </Button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {item.examplePrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleCopyPrompt(prompt)}
                          className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <span className="min-w-0 flex-1">&ldquo;{prompt}&rdquo;</span>
                          <CopyIcon
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
                          />
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}

                {item.tools.length > 0 ? (
                  <section className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheckIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                      <h3 className="text-sm font-medium text-foreground">Aksi dan izin</h3>
                    </div>
                    <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                      {item.tools.map((tool) => (
                        <li
                          key={tool.label}
                          className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground">{tool.label}</p>
                            <p className="text-xs text-muted-foreground">{tool.description}</p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'w-fit shrink-0 text-[11px]',
                              tool.permission === 'approval'
                                ? 'border-warning-border bg-warning-soft text-warning-soft-foreground'
                                : 'border-border bg-muted/60 text-muted-foreground',
                            )}
                          >
                            {tool.permission === 'approval' ? 'Perlu persetujuan' : 'Baca saja'}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <section className="flex flex-col gap-2.5 border-t border-border pt-4">
                  <h3 className="text-sm font-medium text-foreground">Detail</h3>
                  <DetailGrid>
                    <DetailItem label="Penyedia" value={item.provider} />
                    <DetailItem label="Kategori" value={item.category} />
                    {connected && email !== null ? (
                      <DetailItem label="Akun terhubung" value={email} fullWidth />
                    ) : null}
                    <DetailItem label="Model akses" value={item.accessSummary} fullWidth />
                  </DetailGrid>
                </section>

                {item.availability === 'available' && !configured ? (
                  <p className="text-xs text-muted-foreground">
                    Kredensial OAuth Google belum diisi di server ini.
                  </p>
                ) : null}
              </div>

              <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
                {item.availability === 'coming_soon' ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled
                    className="min-h-11 w-full cursor-not-allowed sm:min-h-9"
                  >
                    Segera hadir
                  </Button>
                ) : connected ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {item.manageLink !== undefined ? (
                      <Button
                        asChild
                        variant="outline"
                        className="min-h-11 cursor-pointer sm:min-h-9"
                      >
                        <Link to={item.manageLink.to}>
                          <FolderOpenIcon data-icon="inline-start" />
                          {item.manageLink.label}
                        </Link>
                      </Button>
                    ) : (
                      <span />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={state === 'needs_reconnect' ? 'default' : 'outline'}
                        disabled={busy || !configured}
                        onClick={onConnect}
                        className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
                      >
                        Hubungkan ulang
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => setConfirmOpen(true)}
                        className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
                      >
                        Putuskan
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {item.manageLink !== undefined ? (
                      <Button
                        asChild
                        variant="outline"
                        className="min-h-11 cursor-pointer sm:min-h-9"
                      >
                        <Link to={item.manageLink.to}>
                          <FolderOpenIcon data-icon="inline-start" />
                          {item.manageLink.label}
                        </Link>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      disabled={busy || !configured}
                      onClick={onConnect}
                      className="min-h-11 flex-1 cursor-pointer disabled:cursor-not-allowed sm:min-h-9 sm:flex-initial"
                    >
                      {configured ? `Hubungkan ${item.name}` : 'Belum dikonfigurasi'}
                    </Button>
                  </div>
                )}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmActionDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={item !== null ? `Putuskan ${item.name}?` : 'Putuskan integrasi?'}
        description={
          item?.id === 'google-workspace'
            ? 'Snapshot file yang sudah tersimpan di Files tetap aman, tetapi akses baca dan edit langsung ke Google Drive akan berhenti.'
            : 'Artha tidak lagi dapat membaca kotak masuk langsung atau mengirim email dari akun Gmail ini hingga dihubungkan kembali.'
        }
        confirmLabel="Putuskan"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={() => {
          setConfirmOpen(false);
          onDisconnect();
        }}
      />
    </>
  );
}
