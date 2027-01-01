import { z } from 'zod';
import { stripControlAndBidiChars } from '../../skills/skills.request.js';
import { MAX_MENTIONED_ENTITIES_PER_KIND } from '../chat.dto.js';
import type { AttachedContextFileSummary } from '../tools/file-context.dto.js';
import { wrapUntrustedLevel2Data, type ReadToolsRepositories } from '../tools/read-tools.js';
import type { ChatMessageRecord } from './agent.dto.js';

const uuidSchema = z.uuid();
const MAX_ATTACHED_FILES_SUMMARY = 20;
const MAX_FILE_NAME_CHARS = 160;
const MAX_MIME_TYPE_CHARS = 100;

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

function sanitizeAttachedFilesBlock(
  files: readonly AttachedContextFileSummary[] | undefined,
): string | null {
  if (files === undefined || files.length === 0) {
    return null;
  }
  const items = files.slice(0, MAX_ATTACHED_FILES_SUMMARY).map((file) => ({
    id: stripControlAndBidiChars(file.id, false).trim().slice(0, 64),
    name: stripControlAndBidiChars(file.file_name, false).trim().slice(0, MAX_FILE_NAME_CHARS),
    mime_type:
      typeof file.mime_type === 'string'
        ? stripControlAndBidiChars(file.mime_type, false).trim().slice(0, MAX_MIME_TYPE_CHARS)
        : null,
    source_type: file.source_type,
  }));
  if (items.length === 0) {
    return null;
  }
  return wrapUntrustedLevel2Data('attached_files', items);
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

  const blocks: string[] = [];
  const { productIds, contactIds } = extractMentionedEntityIds(triggerMessage.metadata);
  if (productIds.length > 0 || contactIds.length > 0) {
    const [products, contacts] = await Promise.all([
      productIds.length > 0 && params.readRepos.products.listByIds !== undefined
        ? params.readRepos.products.listByIds(productIds, params.userId, params.workspaceId)
        : Promise.resolve([]),
      contactIds.length > 0 && params.readRepos.contacts.listByIds !== undefined
        ? params.readRepos.contacts.listByIds(contactIds, params.userId, params.workspaceId)
        : Promise.resolve([]),
    ]);

    if (products.length > 0 || contacts.length > 0) {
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
      blocks.push(wrapUntrustedLevel2Data('mentioned_entities', payload));
    }
  }

  const attachedFilesBlock = sanitizeAttachedFilesBlock(triggerMessage.context_files);
  if (attachedFilesBlock !== null) {
    blocks.push(attachedFilesBlock);
  }

  if (blocks.length === 0) {
    return null;
  }

  return {
    triggerMessageId: triggerMessage.id,
    block: blocks.join('\n'),
  };
}
