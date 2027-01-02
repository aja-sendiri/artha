import { apiRequest } from '@/lib/api-client';
import {
  isConversationResource,
  type ConversationResource,
} from '@/features/chat/types/schema';

export interface PinConversationParams {
  readonly conversationId: string;
  readonly pinned: boolean;
  readonly workspaceId?: string | null;
  readonly signal?: AbortSignal;
}

export async function pinConversation(
  params: PinConversationParams,
): Promise<ConversationResource> {
  return apiRequest(
    `/api/chat/conversations/${encodeURIComponent(params.conversationId)}/pin`,
    isConversationResource,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ pinned: params.pinned }),
      workspaceId: params.workspaceId,
      signal: params.signal,
    },
  );
}
