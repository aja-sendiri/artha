import { apiRequest } from '@/lib/api-client';
import type { MessageDisplayPart } from '@/features/chat/utils/chat-message-parts';
import {
  isEnqueueMessageResource,
  type AgentMode,
  type EnqueueMessageResource,
} from '@/features/chat/types/schema';

export interface EnqueueMessageParams {
  readonly conversationId: string;
  readonly content: string;
  readonly idempotencyKey: string;
  readonly mode?: AgentMode;
  readonly contextFileIds?: readonly string[];
  readonly skillIds?: readonly string[];
  readonly productIds?: readonly string[];
  readonly contactIds?: readonly string[];
  readonly parts?: readonly MessageDisplayPart[];
  readonly workspaceId?: string | null;
  readonly signal?: AbortSignal;
}

export async function enqueueMessage(
  params: EnqueueMessageParams,
): Promise<EnqueueMessageResource> {
  const bodyPayload: Record<string, unknown> = {
    conversation_id: params.conversationId,
    content: params.content,
    idempotency_key: params.idempotencyKey,
  };
  if (params.mode !== undefined) {
    bodyPayload.mode = params.mode;
  }
  if (params.contextFileIds !== undefined && params.contextFileIds.length > 0) {
    bodyPayload.context_file_ids = params.contextFileIds;
  }
  if (params.skillIds !== undefined && params.skillIds.length > 0) {
    bodyPayload.skill_ids = params.skillIds;
  }
  if (params.productIds !== undefined && params.productIds.length > 0) {
    bodyPayload.product_ids = params.productIds;
  }
  if (params.contactIds !== undefined && params.contactIds.length > 0) {
    bodyPayload.contact_ids = params.contactIds;
  }
  if (params.parts !== undefined && params.parts.length > 0) {
    bodyPayload.parts = params.parts;
  }

  return apiRequest('/api/chat/messages', isEnqueueMessageResource, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(bodyPayload),
    workspaceId: params.workspaceId,
    signal: params.signal,
  });
}
