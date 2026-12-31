import { afterAll, afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { deleteApproval } from '@/features/approvals/api/deleteApproval';

mock.module('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'test-token-123' } },
        error: null,
      }),
    },
  },
}));

describe('deleteApproval', () => {
  const fetchSpy = spyOn(globalThis, 'fetch');

  afterEach(() => {
    fetchSpy.mockReset();
  });

  afterAll(() => {
    fetchSpy.mockRestore();
  });

  test('sends DELETE request to encoded approval endpoint with workspace header', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, message: 'Dihapus', data: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await deleteApproval('draft/with space', 'ws-123');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(String(url)).toContain('/api/approvals/draft%2Fwith%20space');
    expect(init?.method).toBe('DELETE');
    const headers = new Headers(init?.headers);
    expect(headers.get('X-Workspace-Id')).toBe('ws-123');
    expect(headers.get('Authorization')).toBe('Bearer test-token-123');
  });

  test('throws ApiError message when server rejects deletion', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, message: 'Draf sudah disetujui dan tidak dapat dihapus.' }),
        {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await expect(deleteApproval('draft-approved', 'ws-123')).rejects.toThrow(
      'Draf sudah disetujui dan tidak dapat dihapus.',
    );
  });
});
