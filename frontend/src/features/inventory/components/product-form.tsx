import { useState } from 'react';
import { formatRupiahId } from '@/features/approvals';
import { saveProduct } from '@/features/inventory/api/inventory-api';
import { InventoryField, InventoryForm } from '@/features/inventory/components/inventory-form';
import type { InventoryFormSlotProps } from '@/features/inventory/components/inventory-section';
import type { Product } from '@/features/inventory/types/schema';
import { formatAmount, parseAmount } from '@/features/inventory/utils/inventory-format';

function requireAmount(label: string, raw: string): number {
  const value = parseAmount(raw);
  if (value === null) {
    throw new Error(`${label} harus berupa angka, misalnya 10 atau 85.000.`);
  }
  return value;
}

function getPriceHint(raw: string): string {
  const value = parseAmount(raw);
  return value === null ? 'Isi angka, misalnya 85.000' : formatRupiahId(value);
}

export function ProductForm({ item, workspaceId, ...actions }: InventoryFormSlotProps<Product>) {
  const [form, setForm] = useState({
    name: item?.name ?? '',
    sku: item?.sku ?? '',
    unit: item?.unit ?? 'pcs',
    stock: formatAmount(item?.stock_qty ?? 0),
    threshold: formatAmount(item?.min_stock_threshold ?? 5),
    buyPrice: formatAmount(item?.buy_price ?? 0),
    sellPrice: formatAmount(item?.sell_price ?? 0),
  });

  function bind(key: keyof typeof form) {
    return {
      id: `product-${key}`,
      value: form[key],
      onChange: (event: { target: { value: string } }) =>
        setForm((current) => ({ ...current, [key]: event.target.value })),
    };
  }

  async function handleSave(): Promise<string> {
    const saved = await saveProduct(workspaceId, item, {
      name: form.name,
      sku: form.sku,
      unit: form.unit,
      stock_qty: requireAmount('Stok', form.stock),
      min_stock_threshold: requireAmount('Stok minimum', form.threshold),
      buy_price: requireAmount('Harga beli', form.buyPrice),
      sell_price: requireAmount('Harga jual', form.sellPrice),
    });
    return saved.name;
  }

  return (
    <InventoryForm onSave={handleSave} {...actions}>
      <InventoryField label="Nama produk" maxLength={150} required {...bind('name')} />
      <div className="grid grid-cols-2 gap-3">
        <InventoryField label="SKU (opsional)" maxLength={50} {...bind('sku')} />
        <InventoryField label="Satuan" maxLength={20} required {...bind('unit')} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <InventoryField label="Stok" inputMode="decimal" required {...bind('stock')} />
        <InventoryField
          label="Stok minimum"
          inputMode="decimal"
          required
          {...bind('threshold')}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <InventoryField
          label="Harga beli"
          inputMode="decimal"
          required
          hint={getPriceHint(form.buyPrice)}
          {...bind('buyPrice')}
        />
        <InventoryField
          label="Harga jual"
          inputMode="decimal"
          required
          hint={getPriceHint(form.sellPrice)}
          {...bind('sellPrice')}
        />
      </div>
    </InventoryForm>
  );
}
