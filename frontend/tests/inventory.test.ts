import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { withNuqsTestingAdapter } from 'nuqs/adapters/testing';
import { extractAuditNote } from '@/features/approvals';
import { InventoryLoadingSkeleton } from '@/features/inventory/components/inventory-loading-skeleton';
import {
  inventoryUrlParsers,
  useInventoryUrlState,
} from '@/features/inventory/hooks/useInventoryUrlState';
import { formatAmount, matchesSearch, parseAmount } from '@/features/inventory/utils/inventory-format';

describe('inventory amounts', () => {
  test('reads Indonesian and plain number formats', () => {
    expect(parseAmount('85.000')).toBe(85000);
    expect(parseAmount('1.250.000,50')).toBe(1250000.5);
    expect(parseAmount(' 85000 ')).toBe(85000);
    expect(parseAmount('1,5')).toBe(1.5);
    expect(parseAmount('1.5')).toBe(1.5);
  });

  test('rejects unclear input instead of guessing', () => {
    for (const raw of ['', 'abc', '-1', '1,234', '85,000', '1.23.4', '1e5', '0.500']) {
      expect(parseAmount(raw)).toBeNull();
    }
  });

  test('keeps every stored value when a form is reopened and saved', () => {
    for (const value of [0, 0.5, 1.15, 999, 1000, 85000, 1250000.55]) {
      expect(parseAmount(formatAmount(value))).toBe(value);
    }
  });
});

test('searches across fields without case', () => {
  expect(matchesSearch('KOPI', ['Biji kopi', null])).toBe(true);
  expect(matchesSearch('teh', ['Biji kopi', null])).toBe(false);
  expect(matchesSearch(' ', ['Biji kopi'])).toBe(true);
});

test('describes a manual stock change in the audit history', () => {
  expect(extractAuditNote({ name: 'Kopi', stock_before: 10, stock_after: 1200 })).toBe(
    'Stok 10 menjadi 1.200',
  );
});

describe('inventory URL state and loading skeleton', () => {
  test('sanitizes ?q= for products and defaults tab to products', () => {
    expect(inventoryUrlParsers.tab.parse('contacts')).toBe('contacts');
    expect(inventoryUrlParsers.tab.parse('invalid')).toBeNull();
    expect(inventoryUrlParsers.q.parse('  kopi\n\tarabika  ')).toBe('kopi arabika');
    expect(inventoryUrlParsers.q.parse('a'.repeat(150)).length).toBe(100);
  });

  test('renders accessible 2-line skeletons for both products and contacts', () => {
    const productHtml = renderToStaticMarkup(
      createElement(InventoryLoadingSkeleton, { noun: 'produk' }),
    );
    expect(productHtml).toContain('aria-busy="true"');
    expect(productHtml).toContain('aria-label="Memuat produk"');
    expect(productHtml).toContain('motion-reduce:animate-none');

    const contactHtml = renderToStaticMarkup(
      createElement(InventoryLoadingSkeleton, { noun: 'kontak' }),
    );
    expect(contactHtml).toContain('aria-label="Memuat kontak"');
    expect(contactHtml).toContain('rounded-full');
  });

  test('hydrates useInventoryUrlState safely and hides ?q= on contacts tab', () => {
    function Probe() {
      const state = useInventoryUrlState();
      return createElement('div', null, `${state.tab}|${state.productSearch}`);
    }

    const ProductsWrapper = withNuqsTestingAdapter({ searchParams: '?tab=products&q=kopi' });
    const productsHtml = renderToStaticMarkup(
      createElement(ProductsWrapper, null, createElement(Probe)),
    );
    expect(productsHtml).toContain('products|kopi');

    const ContactsWrapper = withNuqsTestingAdapter({ searchParams: '?tab=contacts&q=rahasia' });
    const contactsHtml = renderToStaticMarkup(
      createElement(ContactsWrapper, null, createElement(Probe)),
    );
    expect(contactsHtml).toContain('contacts|');
    expect(contactsHtml).not.toContain('rahasia');
  });
});
