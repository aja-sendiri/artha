import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

export const deleteConversationResultSchema = z.object({
  deleted: z.literal(true),
  id: z.string().min(1),
});

export type DeleteConversationResult = z.infer<typeof deleteConversationResultSchema>;

export function isDeleteConversationResult(
  value: unknown,
): value is DeleteConversationResult {
  return deleteConversationResultSchema.safeParse(value).success;
}

export interface DeleteConversationParams {
  readonly conversationId: string;
  readonly workspaceId?: string | null;
  readonly signal?: AbortSignal;
}

export async function deleteConversation(
  params: DeleteConversationParams,
): Promise<DeleteConversationResult> {
  return apiRequest(
    `/api/chat/conversations/${encodeURIComponent(params.conversationId)}`,
    isDeleteConversationResult,
    {
      method: 'DELETE',
      workspaceId: params.workspaceId,
      signal: params.signal,
    },
  );
}
