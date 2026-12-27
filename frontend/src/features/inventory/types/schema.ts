import { z } from 'zod';

const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  sku: z.string().nullable(),
  unit: z.string(),
  stock_qty: z.number(),
  min_stock_threshold: z.number(),
  buy_price: z.number(),
  sell_price: z.number(),
});

const contactSchema = z.object({
  id: z.string(),
  type: z.enum(['supplier', 'customer']),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
});

const productsListSchema = z.object({ items: z.array(productSchema) });
const contactsListSchema = z.object({ items: z.array(contactSchema) });

export type Product = z.infer<typeof productSchema>;
export type Contact = z.infer<typeof contactSchema>;
export type ProductBody = Omit<Product, 'id'>;
export type ContactBody = Omit<Contact, 'id'>;

export function isProduct(value: unknown): value is Product {
  return productSchema.safeParse(value).success;
}

export function isContact(value: unknown): value is Contact {
  return contactSchema.safeParse(value).success;
}

export function isProductsList(value: unknown): value is { items: Product[] } {
  return productsListSchema.safeParse(value).success;
}

export function isContactsList(value: unknown): value is { items: Contact[] } {
  return contactsListSchema.safeParse(value).success;
}
