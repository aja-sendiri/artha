import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { connectGoogleWorkspace } from '@/features/settings/api/google-workspace-api';
import { ApiError } from '@/lib/api-client';

export function GoogleWorkspaceCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;

    const finish = async () => {
      const code = params.get('code');
      const state = params.get('state');
      if (code === null || state === null) {
        toast.info('Google Workspace tidak jadi dihubungkan.');
      } else {
        try {
          const result = await connectGoogleWorkspace(code, state);
          toast.success('Google Workspace terhubung', {
            description: result.email ?? undefined,
          });
        } catch (err: unknown) {
          toast.error(
            err instanceof ApiError ? err.message : 'Gagal menghubungkan Google Workspace.',
          );
        }
      }
      await navigate('/settings?tab=integrasi', { replace: true });
    };
    void finish();
  }, [navigate, params]);

  return (
    <p role="status" className="text-sm text-muted-foreground">
      Menghubungkan Google Workspace...
    </p>
  );
}
