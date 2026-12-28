import { apiRequest } from '@/lib/api-client';
import { isActionDraft } from '@/features/approvals/types/schema';
import type { ActionDraft } from '@/features/approvals/types/schema';
import type { ApprovalEditBody } from '@/features/approvals/utils/approval-edit';

export async function editApproval(
  id: string,
  body: ApprovalEditBody,
  workspaceId: string | null,
): Promise<ActionDraft> {
  return apiRequest(`/api/approvals/${encodeURIComponent(id)}`, isActionDraft, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    workspaceId,
  });
}
