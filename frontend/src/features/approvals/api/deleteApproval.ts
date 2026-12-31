import { apiRequest } from '@/lib/api-client';

function isNullData(value: unknown): value is null {
  return value === null;
}

export async function deleteApproval(
  id: string,
  workspaceId?: string | null,
): Promise<void> {
  await apiRequest(`/api/approvals/${encodeURIComponent(id)}`, isNullData, {
    method: 'DELETE',
    workspaceId,
  });
}
