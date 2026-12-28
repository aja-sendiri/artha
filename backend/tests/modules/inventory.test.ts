import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { app } from '../../src/app.js';
import { AppException } from '../../src/exceptions/app-exception.js';
import type { AuditLogInputDto } from '../../src/modules/approvals/approvals.dto.js';
import type { ContactsRepository } from '../../src/modules/contacts/contacts.dto.js';
import { parseContactRequest } from '../../src/modules/contacts/contacts.request.js';
import { createContact, updateContact } from '../../src/modules/contacts/contacts.service.js';
import type { ProductRowDto, ProductsRepository } from '../../src/modules/products/products.dto.js';
import { createProductsRepository } from '../../src/modules/products/products.repository.js';
import {
  parseCreateProductRequest,
  parseUpdateProductRequest,
} from '../../src/modules/products/products.request.js';
import { createProduct, updateProduct } from '../../src/modules/products/products.service.js';

const USER = '00000000-0000-4000-8000-00000000000a';
const OTHER_USER = '00000000-0000-4000-8000-00000000000b';
const WS = '30000000-0000-4000-8000-000000000001';
const ID = '50000000-0000-4000-8000-000000000001';

const input = {
  name: 'Kopi Fiktif',
  sku: null,
  unit: 'kg',
  stock_qty: 10,
  min_stock_threshold: 5,
  buy_price: 80000,
  sell_price: 100000,
};

function setup() {
  const audits: AuditLogInputDto[] = [];
  const audit = {
    async recordAuditLog(entry: AuditLogInputDto) {
      audits.push(entry);
    },
  };
  let product: ProductRowDto = { ...input, id: ID };
  const owns = (id: string, userId: string, ws: string) => id === ID && userId === USER && ws === WS;
  const products: ProductsRepository = {
    list: async () => [product],
    exists: async (id, userId, ws) => owns(id, userId, ws),
    create: async (_userId, _ws, next) => ({ ...next, id: ID }),
    async update(id, userId, ws, { expected_stock_qty, ...next }) {
      if (!owns(id, userId, ws) || product.stock_qty !== expected_stock_qty) return null;
      product = { ...next, id };
      return product;
    },
  };
  const contacts: ContactsRepository = {
    list: async () => [],
    create: async (_userId, _ws, next) => ({ ...next, id: ID }),
    update: async (id, userId, ws, next) => (owns(id, userId, ws) ? { ...next, id } : null),
  };
  return { audits, audit, products, contacts };
}

describe('products', () => {
  test('logs stock before and after only when it changed', async () => {
    const { audits, audit, products } = setup();
    await createProduct(USER, WS, input, products, audit);
    await updateProduct(ID, USER, WS, { ...input, stock_qty: 12, expected_stock_qty: 10 }, products, audit);
    await updateProduct(ID, USER, WS, { ...input, stock_qty: 12, expected_stock_qty: 12 }, products, audit);
    expect(audits.map((entry) => [entry.event, entry.metadata])).toEqual([
      ['product_created', { name: 'Kopi Fiktif' }],
      ['product_updated', { name: 'Kopi Fiktif', stock_before: 10, stock_after: 12 }],
      ['product_updated', { name: 'Kopi Fiktif' }],
    ]);
  });

  test('refuses a stale stock value and hides products of other owners', async () => {
    const { audits, audit, products } = setup();
    const stale = { ...input, expected_stock_qty: 7 };
    await expect(updateProduct(ID, USER, WS, stale, products, audit)).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(updateProduct(ID, OTHER_USER, WS, stale, products, audit)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(audits).toEqual([]);
  });

  test('scopes writes to the owner and reports a duplicate SKU', async () => {
    const calls: { text: string; values: readonly unknown[] }[] = [];
    const repo = createProductsRepository({
      async query(text, values = []) {
        calls.push({ text, values });
        throw Object.assign(new Error('duplicate'), { errno: '23505' });
      },
    });
    await expect(
      repo.update(ID, USER, WS, { ...input, expected_stock_qty: 10 }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(calls[0]?.text).toContain('user_id = $1');
    expect(calls[0]?.text).toContain('workspace_id = $2');
    expect(calls[0]?.values.slice(0, 3)).toEqual([USER, WS, ID]);
  });
});

describe('contacts', () => {
  test('logs changes and hides contacts of other owners', async () => {
    const { audits, audit, contacts } = setup();
    const contact = { type: 'supplier', name: 'Toko Contoh', phone: null, email: null, notes: null } as const;
    await createContact(USER, WS, contact, contacts, audit);
    await updateContact(ID, USER, WS, contact, contacts, audit);
    await expect(updateContact(ID, OTHER_USER, WS, contact, contacts, audit)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(audits.map((entry) => entry.event)).toEqual(['contact_created', 'contact_updated']);
  });
});

describe('inventory requests', () => {
  const probe = new Hono();
  probe.onError((error, c) => c.json({}, error instanceof AppException ? error.statusCode : 500));
  probe.post('/product', async (c) => c.json(await parseCreateProductRequest(c)));
  probe.put('/product', async (c) => c.json(await parseUpdateProductRequest(c)));
  probe.post('/contact', async (c) => c.json(await parseContactRequest(c)));
  const send = (path: string, body: unknown, method = 'POST') =>
    probe.request(path, { method, body: JSON.stringify(body) });

  test('normalizes blank values and accepts two decimals', async () => {
    const product = await send('/product', { ...input, name: ' Kopi ', sku: ' ', stock_qty: 1.15 });
    expect(await product.json()).toEqual({ ...input, name: 'Kopi', stock_qty: 1.15 });
    const contact = await send('/contact', {
      type: 'customer',
      name: 'Budi Contoh',
      phone: '+62 812-0000',
      email: '',
      notes: ' ',
    });
    expect(await contact.json()).toMatchObject({ phone: '+62 812-0000', email: null, notes: null });
  });

  test('rejects invalid values', async () => {
    const contact = { type: 'supplier', name: 'A', phone: null, email: null, notes: null };
    const responses = await Promise.all([
      send('/product', { ...input, stock_qty: -1 }),
      send('/product', { ...input, sell_price: 1.234 }),
      send('/product', { ...input, name: ' ' }),
      send('/product', { ...input, user_id: OTHER_USER }),
      send('/product', input, 'PUT'),
      send('/contact', { ...contact, email: 'bukan-email' }),
      send('/contact', { ...contact, phone: 'abc' }),
      send('/contact', { ...contact, type: 'lainnya' }),
    ]);
    expect(responses.map((response) => response.status)).toEqual(Array(8).fill(400));
  });

  test('requires a login token', async () => {
    expect((await app.request('/api/products')).status).toBe(401);
    expect((await app.request('/api/contacts')).status).toBe(401);
  });
});
