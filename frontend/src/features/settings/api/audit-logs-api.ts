import { isAuditLogs, type AuditLogs } from '@/features/settings/types/schema';
import { apiRequest } from '@/lib/api-client';

export async function getAuditLogs(
  workspaceId: string,
  limit: number,
  signal: AbortSignal,
): Promise<AuditLogs> {
  return apiRequest(`/api/audit-logs?limit=${limit}`, isAuditLogs, { signal, workspaceId });
}
