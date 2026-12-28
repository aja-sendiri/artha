import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';

const rewindResultSchema = z.object({ cancelled_draft_count: z.number().int().nonnegative() });

export type RewindResult = z.infer<typeof rewindResultSchema>;

export interface RewindConversationParams {
  readonly conversationId: string;
  readonly messageId: string;
  readonly workspaceId: string | null;
}

export async function rewindConversation(
  params: RewindConversationParams,
): Promise<RewindResult> {
  return apiRequest(
    `/api/chat/conversations/${encodeURIComponent(params.conversationId)}/rewind`,
    (value: unknown): value is RewindResult => rewindResultSchema.safeParse(value).success,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_id: params.messageId }),
      workspaceId: params.workspaceId,
    },
  );
}
