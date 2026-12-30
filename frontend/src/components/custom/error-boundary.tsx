import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircleIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly fallbackTitle?: string;
  readonly fallbackDescription?: string;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error:', error.name, error.message, info.componentStack);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.fallbackTitle ?? 'Terjadi gangguan pada tampilan';
    const description =
      this.props.fallbackDescription ??
      'Halaman mengalami kesalahan tak terduga. Muat ulang untuk melanjutkan.';

    return (
      <div
        role="alert"
        className="flex min-h-60 flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center"
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-destructive-soft text-destructive-soft-foreground">
          <AlertCircleIcon className="size-6" aria-hidden="true" />
        </div>
        <div className="flex max-w-md flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Button
          type="button"
          onClick={this.handleReload}
          className="min-h-11 cursor-pointer gap-2 sm:min-h-9"
        >
          <RefreshCwIcon className="size-4" aria-hidden="true" />
          Muat ulang halaman
        </Button>
      </div>
    );
  }
}
