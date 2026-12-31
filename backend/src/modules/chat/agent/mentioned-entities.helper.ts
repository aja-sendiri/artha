import { z } from 'zod';
import { MAX_MENTIONED_ENTITIES_PER_KIND } from '../chat.dto.js';
import { wrapUntrustedLevel2Data, type ReadToolsRepositories } from '../tools/read-tools.js';
import type { ChatMessageRecord } from './agent.dto.js';

const uuidSchema = z.uuid();

export interface MentionedEntityIds {
  readonly productIds: string[];
  readonly contactIds: string[];
}

function readBoundedUuidList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  for (const item of value) {
    const parsed = uuidSchema.safeParse(item);
    if (!parsed.success) {
      continue;
    }
    seen.add(parsed.data);
    if (seen.size >= MAX_MENTIONED_ENTITIES_PER_KIND) {
      break;
    }
  }
  return Array.from(seen);
}

export function extractMentionedEntityIds(
  metadata: Record<string, unknown>,
): MentionedEntityIds {
  return {
    productIds: readBoundedUuidList(metadata.mentioned_product_ids),
    contactIds: readBoundedUuidList(metadata.mentioned_contact_ids),
  };
}

export async function loadMentionedEntitiesContext(params: {
  readonly history: readonly ChatMessageRecord[];
  readonly triggerMessageId: string;
  readonly userId: string;
  readonly workspaceId: string;
  readonly readRepos: Pick<ReadToolsRepositories, 'products' | 'contacts'>;
}): Promise<{ readonly triggerMessageId: string; readonly block: string } | null> {
  const triggerMessage =
    params.history.find((item) => item.id === params.triggerMessageId && item.role === 'user') ??
    [...params.history].reverse().find((item) => item.role === 'user');
  if (triggerMessage === undefined) {
    return null;
  }

  const { productIds, contactIds } = extractMentionedEntityIds(triggerMessage.metadata);
  if (productIds.length === 0 && contactIds.length === 0) {
    return null;
  }

  const [products, contacts] = await Promise.all([
    productIds.length > 0 && params.readRepos.products.listByIds !== undefined
      ? params.readRepos.products.listByIds(productIds, params.userId, params.workspaceId)
      : Promise.resolve([]),
    contactIds.length > 0 && params.readRepos.contacts.listByIds !== undefined
      ? params.readRepos.contacts.listByIds(contactIds, params.userId, params.workspaceId)
      : Promise.resolve([]),
  ]);

  if (products.length === 0 && contacts.length === 0) {
    return null;
  }

  const payload = {
    products: products.map((row) => ({
      id: row.id,
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      stock_qty: row.stock_qty,
      min_stock_threshold: row.min_stock_threshold,
      buy_price: row.buy_price,
      sell_price: row.sell_price,
    })),
    contacts: contacts.map((row) => ({
      id: row.id,
      type: row.type,
      name: row.name,
      phone: row.phone,
      email: row.email,
      notes: row.notes,
    })),
  };

  return {
    triggerMessageId: triggerMessage.id,
    block: wrapUntrustedLevel2Data('mentioned_entities', payload),
  };
}
