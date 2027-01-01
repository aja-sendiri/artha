import { createElement } from 'react';
import {
  fuzzyFilter,
  getTokens,
  type ComposerValue,
  type ContextItem,
  type Trigger,
} from '@mirayavandiepen/bricka';
import { Package, User } from 'lucide-react';
import { z } from 'zod';
import { getContacts, getProducts } from '@/features/inventory/api/inventory-api';
import type { Contact, Product } from '@/features/inventory/types/schema';

export const MAX_MENTIONED_ENTITIES_PER_KIND = 5;

export const entityTokenDataSchema = z.object({
  kind: z.enum(['product', 'contact']),
  id: z.uuid(),
  name: z.string().min(1),
  subtitle: z.string(),
});

export type EntityTokenData = z.infer<typeof entityTokenDataSchema>;

export interface EntityMentionIds {
  readonly productIds: string[];
  readonly contactIds: string[];
}

function toProductContextItem(product: Product): ContextItem<EntityTokenData> {
  const subtitle = `Stok: ${product.stock_qty} ${product.unit}`;
  const keywords = [product.name, product.unit, 'produk', 'stok'];
  if (product.sku !== null && product.sku.trim() !== '') {
    keywords.push(product.sku.trim());
  }
  return {
    id: `product:${product.id}`,
    label: product.name,
    type: 'product',
    description: subtitle,
    keywords,
    text: product.name,
    icon: createElement(Package, { className: 'size-3.5' }),
    data: {
      kind: 'product',
      id: product.id,
      name: product.name,
      subtitle,
    },
  };
}

function toContactContextItem(contact: Contact): ContextItem<EntityTokenData> {
  const roleLabel = contact.type === 'supplier' ? 'Pemasok' : 'Pelanggan';
  const email = contact.email !== null ? contact.email.trim() : '';
  const subtitle = email !== '' ? `${roleLabel} · ${email}` : roleLabel;
  const keywords = [contact.name, roleLabel, 'kontak'];
  if (email !== '') {
    keywords.push(email);
  }
  if (contact.phone !== null && contact.phone.trim() !== '') {
    keywords.push(contact.phone.trim());
  }
  return {
    id: `contact:${contact.id}`,
    label: contact.name,
    type: 'contact',
    description: subtitle,
    keywords,
    text: contact.name,
    icon: createElement(User, { className: 'size-3.5' }),
    data: {
      kind: 'contact',
      id: contact.id,
      name: contact.name,
      subtitle,
    },
  };
}

function readEntityKind(item: ContextItem): 'product' | 'contact' {
  const parsed = entityTokenDataSchema.safeParse(item.data);
  if (parsed.success) {
    return parsed.data.kind;
  }
  return item.type === 'contact' ? 'contact' : 'product';
}

export function createInventoryMentionTrigger(params: {
  readonly getWorkspaceId: () => string | null;
  readonly loadProducts?: typeof getProducts;
  readonly loadContacts?: typeof getContacts;
}): Trigger {
  let cachedWorkspaceId: string | null = null;
  let cachedItems: ContextItem<EntityTokenData>[] | null = null;
  const productsLoader = params.loadProducts ?? getProducts;
  const contactsLoader = params.loadContacts ?? getContacts;

  return {
    char: '@',
    label: 'Stok & Kontak',
    debounce: 150,
    emptyMessage: 'Belum ada produk atau kontak di workspace ini.',
    items: async ({ query, signal }) => {
      const workspaceId = params.getWorkspaceId();
      if (workspaceId === null) {
        return [];
      }
      if (cachedWorkspaceId !== workspaceId || cachedItems === null) {
        const [productsRes, contactsRes] = await Promise.allSettled([
          productsLoader(workspaceId, signal),
          contactsLoader(workspaceId, signal),
        ]);
        if (signal.aborted || params.getWorkspaceId() !== workspaceId) {
          return [];
        }
        const merged: ContextItem<EntityTokenData>[] = [];
        if (productsRes.status === 'fulfilled') {
          merged.push(...productsRes.value.map(toProductContextItem));
        }
        if (contactsRes.status === 'fulfilled') {
          merged.push(...contactsRes.value.map(toContactContextItem));
        }
        if (productsRes.status === 'fulfilled' && contactsRes.status === 'fulfilled') {
          cachedWorkspaceId = workspaceId;
          cachedItems = merged;
        }
        return fuzzyFilter(merged, query);
      }
      return fuzzyFilter(cachedItems, query);
    },
    renderItem: (item) => {
      const kind = readEntityKind(item);
      const Icon = kind === 'contact' ? User : Package;
      return createElement(
        'div',
        { className: 'flex min-w-0 flex-1 items-center gap-2.5' },
        createElement(
          'span',
          { className: 'bricka-option-icon' },
          createElement(Icon, { className: 'size-3.5' }),
        ),
        createElement(
          'div',
          { className: 'flex min-w-0 flex-1 items-center justify-between gap-3' },
          createElement(
            'span',
            { className: 'bricka-option-label max-w-[55%] shrink-0 truncate font-medium' },
            item.label,
          ),
          item.description !== undefined && item.description !== ''
            ? createElement(
                'span',
                { className: 'bricka-option-description min-w-0 flex-1 truncate text-right text-xs' },
                item.description,
              )
            : null,
        ),
      );
    },
    renderToken: (item) => {
      const kind = readEntityKind(item);
      const Icon = kind === 'contact' ? User : Package;
      return createElement(
        'span',
        { className: 'inline-flex items-center gap-1' },
        createElement(Icon, { className: 'size-3 shrink-0' }),
        createElement('span', null, item.label),
      );
    },
  };
}

export function extractEntityMentionIdsFromValue(value: ComposerValue): EntityMentionIds {
  const tokens = getTokens(value, '@');
  const productSet = new Set<string>();
  const contactSet = new Set<string>();
  for (const token of tokens) {
    const parsed = entityTokenDataSchema.safeParse(token.data);
    if (!parsed.success) {
      continue;
    }
    if (parsed.data.kind === 'product') {
      if (productSet.size < MAX_MENTIONED_ENTITIES_PER_KIND) {
        productSet.add(parsed.data.id);
      }
    } else if (contactSet.size < MAX_MENTIONED_ENTITIES_PER_KIND) {
      contactSet.add(parsed.data.id);
    }
  }
  return {
    productIds: Array.from(productSet),
    contactIds: Array.from(contactSet),
  };
}
