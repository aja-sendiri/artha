import { describe, expect, test } from 'bun:test';
import { extractAuditNote } from '@/features/approvals';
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
