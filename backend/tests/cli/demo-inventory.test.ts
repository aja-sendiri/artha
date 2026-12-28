import { expect, test } from 'bun:test';
import {
  DEMO_CONTACTS,
  DEMO_PRODUCTS,
  seedDemoInventory,
} from '../../src/cli/lib/demo-inventory.js';
import type { ContactRowDto } from '../../src/modules/contacts/contacts.dto.js';
import type { ProductRowDto } from '../../src/modules/products/products.dto.js';

test('adds missing demo rows once and keeps edited ones', async () => {
  const products: ProductRowDto[] = [];
  const contacts: ContactRowDto[] = [];
  const run = () =>
    seedDemoInventory(
      'user',
      'workspace',
      {
        list: async () => products,
        exists: async () => false,
        update: async () => null,
        async create(_userId, _workspaceId, input) {
          const row = { ...input, id: String(products.length) };
          products.push(row);
          return row;
        },
      },
      {
        list: async () => contacts,
        update: async () => null,
        async create(_userId, _workspaceId, input) {
          const row = { ...input, id: String(contacts.length) };
          contacts.push(row);
          return row;
        },
      },
    );

  expect(await run()).toEqual({ products: DEMO_PRODUCTS.length, contacts: DEMO_CONTACTS.length });
  const [first, ...rest] = products.splice(0);
  if (first === undefined) throw new Error('No demo product');
  products.push({ ...first, stock_qty: 99 }, ...rest.slice(1));
  expect(await run()).toEqual({ products: 1, contacts: 0 });
  expect(products[0]?.stock_qty).toBe(99);
  expect(new Set(products.map((row) => row.sku)).size).toBe(DEMO_PRODUCTS.length);
});

test('demo data shows low stock and only uses reserved email addresses', () => {
  expect(DEMO_PRODUCTS.filter((row) => row.stock_qty <= row.min_stock_threshold)).toHaveLength(2);
  for (const { email } of DEMO_CONTACTS) {
    expect(email === null || email.endsWith('@example.com')).toBe(true);
  }
});
