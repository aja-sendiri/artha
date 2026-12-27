import type { ContactInputDto, ContactsRepository } from '../../modules/contacts/contacts.dto.js';
import type { ProductInputDto, ProductsRepository } from '../../modules/products/products.dto.js';

function product(
  sku: string,
  name: string,
  unit: string,
  stock: number,
  minStock: number,
  buyPrice: number,
  sellPrice: number,
): ProductInputDto {
  return {
    sku,
    name,
    unit,
    stock_qty: stock,
    min_stock_threshold: minStock,
    buy_price: buyPrice,
    sell_price: sellPrice,
  };
}

export const DEMO_PRODUCTS: readonly ProductInputDto[] = [
  product('DEMO-KOPI-01', 'Biji Kopi Arabika Demo', 'kg', 4, 10, 145000, 185000),
  product('DEMO-KOPI-02', 'Biji Kopi Robusta Demo', 'kg', 25, 10, 85000, 115000),
  product('DEMO-SUSU-01', 'Susu Segar Demo', 'liter', 6, 12, 18000, 24000),
  product('DEMO-GULA-01', 'Gula Aren Cair Demo', 'liter', 18, 5, 32000, 45000),
  product('DEMO-TEH-01', 'Teh Melati Demo', 'pak', 40, 15, 12000, 18000),
  product('DEMO-GELAS-01', 'Gelas Kertas 8 oz Demo', 'pcs', 750, 200, 650, 1000),
];

export const DEMO_CONTACTS: readonly ContactInputDto[] = [
  {
    type: 'supplier',
    name: 'Pemasok Kopi Fiktif',
    phone: '0800-000-0001',
    email: 'pemasok.kopi@example.com',
    notes: 'Data demo. Memasok biji kopi arabika dan robusta.',
  },
  {
    type: 'supplier',
    name: 'Pemasok Susu Fiktif',
    phone: '0800-000-0002',
    email: 'pemasok.susu@example.com',
    notes: 'Data demo. Memasok susu segar dan gula aren cair.',
  },
  {
    type: 'customer',
    name: 'Kedai Contoh Satu',
    phone: '0800-000-0003',
    email: 'kedai.satu@example.com',
    notes: 'Data demo. Pelanggan rutin biji kopi.',
  },
  {
    type: 'customer',
    name: 'Kantor Contoh Dua',
    phone: '0800-000-0004',
    email: null,
    notes: 'Data demo. Belum punya email.',
  },
];

export async function seedDemoInventory(
  userId: string,
  workspaceId: string,
  products: ProductsRepository,
  contacts: ContactsRepository,
): Promise<{ readonly products: number; readonly contacts: number }> {
  const existingSkus = new Set((await products.list(userId, workspaceId)).map((row) => row.sku));
  const existingNames = new Set((await contacts.list(userId, workspaceId)).map((row) => row.name));
  const newProducts = DEMO_PRODUCTS.filter((row) => !existingSkus.has(row.sku));
  const newContacts = DEMO_CONTACTS.filter((row) => !existingNames.has(row.name));

  for (const row of newProducts) await products.create(userId, workspaceId, row);
  for (const row of newContacts) await contacts.create(userId, workspaceId, row);
  return { products: newProducts.length, contacts: newContacts.length };
}
