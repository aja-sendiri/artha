import { apiRequest } from '@/lib/api-client';
import { isActionDraftDetail } from '@/features/approvals/types/schema';
import type { ActionDraftDetail } from '@/features/approvals/types/schema';
import type { GetApprovalsOptions } from '@/features/approvals/api/getApprovals';

export async function getApprovalById(
  id: string,
  signal?: AbortSignal,
  workspaceId?: string | null,
  options?: GetApprovalsOptions,
): Promise<ActionDraftDetail> {
  return apiRequest(`/api/approvals/${encodeURIComponent(id)}`, isActionDraftDetail, {
    ...(signal !== undefined ? { signal } : {}),
    ...(workspaceId !== undefined ? { workspaceId } : {}),
    ...(options?.silent === true ? { silent: true } : {}),
  });
}
