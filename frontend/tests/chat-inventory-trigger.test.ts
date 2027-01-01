import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ComposerValue, ContextItem } from '@mirayavandiepen/bricka';
import {
  MAX_MENTIONED_ENTITIES_PER_KIND,
  createInventoryMentionTrigger,
  extractEntityMentionIdsFromValue,
} from '@/features/chat/utils/chat-inventory-trigger';
import type { Contact, Product } from '@/features/inventory/types/schema';

const PRODUCT_1: Product = {
  id: '20000000-0000-4000-8000-000000000001',
  name: 'Biji Kopi Arabika',
  sku: 'KOPI-01',
  unit: 'kg',
  stock_qty: 25,
  min_stock_threshold: 5,
  buy_price: 90000,
  sell_price: 120000,
};

const PRODUCT_2: Product = {
  id: '20000000-0000-4000-8000-000000000002',
  name: 'Susu Oat Barista',
  sku: 'SUSU-02',
  unit: 'liter',
  stock_qty: 12,
  min_stock_threshold: 3,
  buy_price: 35000,
  sell_price: 48000,
};

const CONTACT_1: Contact = {
  id: '30000000-0000-4000-8000-000000000001',
  type: 'supplier',
  name: 'Marvello Faisal',
  phone: '08123456789',
  email: 'marvello@example.com',
  notes: null,
};

const CONTACT_2: Contact = {
  id: '30000000-0000-4000-8000-000000000002',
  type: 'customer',
  name: 'Kedai Senja',
  phone: null,
  email: null,
  notes: null,
};

describe('chat composer # trigger (Stok & Kontak)', () => {
  test('loads products and contacts in parallel, caches per workspace, and filters by name/SKU/email', async () => {
    let activeWs: string | null = 'ws-1';
    let productCalls = 0;
    let contactCalls = 0;
    const trigger = createInventoryMentionTrigger({
      getWorkspaceId: () => activeWs,
      loadProducts: async () => {
        productCalls += 1;
        return [PRODUCT_1, PRODUCT_2];
      },
      loadContacts: async () => {
        contactCalls += 1;
        return [CONTACT_1, CONTACT_2];
      },
    });

    const controller = new AbortController();
    const all = await trigger.items({ query: '', signal: controller.signal });
    expect(all.length).toBe(4);
    expect(productCalls).toBe(1);
    expect(contactCalls).toBe(1);

    const bySku = await trigger.items({ query: 'KOPI-01', signal: controller.signal });
    expect(bySku.map((item) => item.label)).toEqual(['Biji Kopi Arabika']);
    expect(productCalls).toBe(1);
    expect(contactCalls).toBe(1);

    const byEmail = await trigger.items({ query: 'marvello@', signal: controller.signal });
    expect(byEmail.map((item) => item.label)).toEqual(['Marvello Faisal']);

    activeWs = 'ws-2';
    await trigger.items({ query: '', signal: controller.signal });
    expect(productCalls).toBe(2);
    expect(contactCalls).toBe(2);

    activeWs = null;
    expect(await trigger.items({ query: '', signal: controller.signal })).toEqual([]);
  });

  test('stays resilient on partial API failure and retries on next request', async () => {
    let failProducts = true;
    let productCalls = 0;
    const trigger = createInventoryMentionTrigger({
      getWorkspaceId: () => 'ws-1',
      loadProducts: async () => {
        productCalls += 1;
        if (failProducts) {
          throw new Error('Network error');
        }
        return [PRODUCT_1];
      },
      loadContacts: async () => [CONTACT_1],
    });

    const signal = new AbortController().signal;
    const partial = await trigger.items({ query: '', signal });
    expect(partial.map((item) => item.label)).toEqual(['Marvello Faisal']);
    expect(productCalls).toBe(1);

    failProducts = false;
    const recovered = await trigger.items({ query: '', signal });
    expect(recovered.length).toBe(2);
    expect(productCalls).toBe(2);
  });

  test('renders product and contact items and tokens cleanly', async () => {
    const trigger = createInventoryMentionTrigger({
      getWorkspaceId: () => 'ws-1',
      loadProducts: async () => [PRODUCT_1],
      loadContacts: async () => [CONTACT_1, CONTACT_2],
    });

    const items = (await trigger.items({
      query: '',
      signal: new AbortController().signal,
    })) as ContextItem[];

    const productItem = items[0]!;
    const supplierItem = items[1]!;
    const customerItem = items[2]!;

    const productHtml = renderToStaticMarkup(trigger.renderItem!(productItem, false));
    expect(productHtml).toContain('Biji Kopi Arabika');
    expect(productHtml).not.toContain('#Biji Kopi Arabika');
    expect(productHtml).toContain('Stok: 25 kg');

    const supplierHtml = renderToStaticMarkup(trigger.renderItem!(supplierItem, false));
    expect(supplierHtml).toContain('Marvello Faisal');
    expect(supplierHtml).not.toContain('#Marvello Faisal');
    expect(supplierHtml).toContain('Pemasok · marvello@example.com');

    const customerHtml = renderToStaticMarkup(trigger.renderItem!(customerItem, false));
    expect(customerHtml).toContain('Pelanggan');

    const tokenHtml = renderToStaticMarkup(trigger.renderToken!(productItem));
    expect(tokenHtml).toContain('Biji Kopi Arabika');
    expect(tokenHtml).not.toContain('#Biji Kopi Arabika');
  });

  test('extracts deduplicated product and contact UUIDs capped at 5 per kind', () => {
    const prodIds = [
      '20000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000002',
      '20000000-0000-4000-8000-000000000003',
      '20000000-0000-4000-8000-000000000004',
      '20000000-0000-4000-8000-000000000005',
      '20000000-0000-4000-8000-000000000006',
    ];
    const value: ComposerValue = [
      {
        type: 'token',
        trigger: '@',
        item: {
          id: 'product:dup-1',
          label: 'P1',
          data: { kind: 'product', id: prodIds[0], name: 'P1', subtitle: '' },
        },
      },
      ...prodIds.map((id, idx) => ({
        type: 'token' as const,
        trigger: '@',
        item: {
          id: `product:${id}`,
          label: `P${idx + 1}`,
          data: { kind: 'product', id, name: `P${idx + 1}`, subtitle: '' },
        },
      })),
      {
        type: 'token',
        trigger: '@',
        item: {
          id: 'invalid',
          label: 'Invalid',
          data: { kind: 'product', id: 'not-a-uuid', name: 'Bad', subtitle: '' },
        },
      },
      {
        type: 'token',
        trigger: '@',
        item: {
          id: `contact:${CONTACT_1.id}`,
          label: CONTACT_1.name,
          data: { kind: 'contact', id: CONTACT_1.id, name: CONTACT_1.name, subtitle: '' },
        },
      },
      {
        type: 'token',
        trigger: '@',
        item: {
          id: `contact:${CONTACT_1.id}-dup`,
          label: CONTACT_1.name,
          data: { kind: 'contact', id: CONTACT_1.id, name: CONTACT_1.name, subtitle: '' },
        },
      },
      {
        type: 'token',
        trigger: '#',
        item: {
          id: 'file-token',
          label: 'stok.xlsx',
          data: { kind: 'product', id: prodIds[5], name: 'WrongTrigger', subtitle: '' },
        },
      },
    ];

    const extracted = extractEntityMentionIdsFromValue(value);
    expect(extracted.productIds).toEqual(prodIds.slice(0, MAX_MENTIONED_ENTITIES_PER_KIND));
    expect(extracted.contactIds).toEqual([CONTACT_1.id]);
  });
});
