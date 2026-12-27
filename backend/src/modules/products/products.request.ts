import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { ProductInputDto, UpdateProductDto } from './products.dto.js';

const MAX_QTY = 9_999_999_999;
const MAX_PRICE = 9_999_999_999_999;

function amountSchema(label: string, max: number) {
  return z
    .number(`${label} harus berupa angka.`)
    .min(0, `${label} tidak boleh kurang dari nol.`)
    .max(max, `${label} terlalu besar.`)
    .multipleOf(0.01, `${label} maksimal dua angka di belakang koma.`);
}

const createProductSchema = z.strictObject({
  name: z
    .string('Nama produk wajib diisi.')
    .trim()
    .min(1, 'Nama produk wajib diisi.')
    .max(150, 'Nama produk maksimal 150 karakter.'),
  sku: z
    .string('SKU harus berupa teks.')
    .trim()
    .max(50, 'SKU maksimal 50 karakter.')
    .nullable()
    .transform((value) => value || null),
  unit: z
    .string('Satuan wajib diisi.')
    .trim()
    .min(1, 'Satuan wajib diisi.')
    .max(20, 'Satuan maksimal 20 karakter.'),
  stock_qty: amountSchema('Stok', MAX_QTY),
  min_stock_threshold: amountSchema('Stok minimum', MAX_QTY),
  buy_price: amountSchema('Harga beli', MAX_PRICE),
  sell_price: amountSchema('Harga jual', MAX_PRICE),
});

const updateProductSchema = createProductSchema.extend({
  expected_stock_qty: z.number('Stok awal wajib disertakan.'),
});

async function parseBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Data produk tidak valid.');
  }
  return parsed.data;
}

export function parseProductId(c: Context): string {
  const parsed = z.uuid().safeParse(c.req.param('id'));
  if (!parsed.success) {
    throw new AppException(400, 'ID produk harus berupa UUID yang valid.');
  }
  return parsed.data;
}

export function parseCreateProductRequest(c: Context): Promise<ProductInputDto> {
  return parseBody(c, createProductSchema);
}

export function parseUpdateProductRequest(c: Context): Promise<UpdateProductDto> {
  return parseBody(c, updateProductSchema);
}
