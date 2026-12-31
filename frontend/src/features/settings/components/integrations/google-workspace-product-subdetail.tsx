import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CopyIcon,
  FolderOpenIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { IntegrationConnectionState } from '@/features/settings/components/integrations/integration-card';
import { GoogleWorkspaceProductIcon } from '@/features/settings/components/integrations/integration-icon';
import type { GoogleWorkspaceProductItem } from '@/features/settings/components/integrations/integrations-catalog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export interface GoogleWorkspaceProductSubdetailProps {
  readonly product: GoogleWorkspaceProductItem;
  readonly state: IntegrationConnectionState;
  readonly email: string | null;
  readonly onBack: () => void;
}

const STATE_NOTE: Record<IntegrationConnectionState, string> = {
  connected: 'Menggunakan koneksi Google Workspace yang aktif.',
  needs_reconnect: 'Koneksi Google Workspace perlu dihubungkan ulang.',
  disconnected: 'Hubungkan Google Workspace terlebih dahulu untuk mengaktifkan layanan ini.',
  coming_soon: 'Segera hadir.',
  unavailable: 'Integrasi Google Workspace belum dikonfigurasi di server ini.',
};

export function GoogleWorkspaceProductSubdetail({
  product,
  state,
  email,
  onBack,
}: GoogleWorkspaceProductSubdetailProps) {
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

  return (
    <>
      <SheetHeader className="border-b border-border pb-4">
        <div className="mb-1 flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="-ml-2 min-h-11 cursor-pointer gap-1.5 px-2 text-muted-foreground hover:text-foreground sm:min-h-8"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            Google Workspace
          </Button>
        </div>
        <div className="flex items-start gap-3.5 pr-8">
          <GoogleWorkspaceProductIcon productId={product.id} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle className="text-lg">{product.name}</SheetTitle>
            <SheetDescription>
              {STATE_NOTE[state]}
              {state === 'connected' && email !== null ? ` (${email})` : ''}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
        <section>
          <p className="text-sm leading-relaxed text-foreground">{product.fullDescription}</p>
        </section>

        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-medium text-foreground">
            Dengan {product.name}, Artha dapat
          </h3>
          <ul className="flex flex-col gap-2">
            {product.capabilities.map((capability) => (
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

        {product.examplePrompts.length > 0 ? (
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-foreground">Coba minta di Chat AI</h3>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="min-h-11 cursor-pointer px-2 text-xs text-primary sm:min-h-8"
              >
                <Link to="/chat">
                  <MessageSquareIcon className="size-3.5" aria-hidden="true" />
                  Buka Chat AI
                </Link>
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {product.examplePrompts.map((prompt) => (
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

        <section className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-medium text-foreground">Aksi dan izin</h3>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {product.tools.map((tool) => (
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

        <section className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
          {product.name} memakai satu izin OAuth <span className="font-medium text-foreground">drive.file</span> bersama Google Drive, Google Sheets, dan Google Docs. Pemutusan koneksi dilakukan dari halaman utama Google Workspace.
        </section>
      </div>

      <SheetFooter className="border-t border-border bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="min-h-11 cursor-pointer sm:min-h-9"
          >
            <ArrowLeftIcon data-icon="inline-start" />
            Kembali
          </Button>
          <Button asChild className="min-h-11 cursor-pointer sm:min-h-9">
            <Link to={product.manageLink.to}>
              <FolderOpenIcon data-icon="inline-start" />
              {product.manageLink.label}
            </Link>
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
