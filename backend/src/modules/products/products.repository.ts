import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { SqlQueryExecutor } from '../../jobs/job-queue.dto.js';
import { getJobSqlClient } from '../../jobs/job-queue.js';
import { createBunSqlExecutor } from '../../jobs/postgres-job-queue.js';
import { isUniqueViolation } from '../../lib/db-helpers.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type { ProductInputDto, ProductsRepository } from './products.dto.js';

const PRODUCT_COLUMNS =
  'id, name, sku, unit, stock_qty, min_stock_threshold, buy_price, sell_price';

const MAX_PRODUCTS = 1000;

const numericSchema = z.union([z.number(), z.string()]).transform(Number);
const productRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  sku: z.string().nullable(),
  unit: z.string(),
  stock_qty: numericSchema,
  min_stock_threshold: numericSchema,
  buy_price: numericSchema,
  sell_price: numericSchema,
});

function failQuery(action: string, error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new AppException(409, 'SKU sudah dipakai produk lain di workspace ini.');
  }
  const message = error instanceof Error ? error.message : 'database error';
  console.error(`Failed to ${action}:`, message);
  throw new AppException(500, 'Terjadi kesalahan pada server. Silakan coba lagi.');
}

function toSqlValues(input: ProductInputDto): unknown[] {
  return [
    input.name,
    input.sku,
    input.unit,
    input.stock_qty,
    input.min_stock_threshold,
    input.buy_price,
    input.sell_price,
  ];
}

export function createProductsRepository(executorOverride?: SqlQueryExecutor): ProductsRepository {
  const runSql = async (action: string, text: string, values: readonly unknown[]) => {
    try {
      const executor = executorOverride ?? createBunSqlExecutor(getJobSqlClient());
      const rows = await executor.query(text, values);
      return rows[0] === undefined ? null : productRowSchema.parse(rows[0]);
    } catch (error: unknown) {
      return failQuery(action, error);
    }
  };

  return {
    async list(userId, workspaceId) {
      const { data, error } = await getSupabaseAdmin()
        .from('products')
        .select(PRODUCT_COLUMNS)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .limit(MAX_PRODUCTS);
      if (error !== null) failQuery('list products', error);

      const parsed = z.array(productRowSchema).safeParse(data);
      if (!parsed.success) failQuery('parse products', parsed.error);
      return parsed.data;
    },

    async exists(id, userId, workspaceId) {
      const { data, error } = await getSupabaseAdmin()
        .from('products')
        .select('id')
        .eq('id', id)
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .maybeSingle();
      if (error !== null) failQuery('find product', error);
      return data !== null;
    },

    async create(userId, workspaceId, input) {
      const created = await runSql(
        'create product',
        `with created as (
           insert into public.products
             (user_id, workspace_id, name, sku, unit, stock_qty, min_stock_threshold, buy_price, sell_price)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           returning ${PRODUCT_COLUMNS}
         ), movement as (
           insert into public.stock_movements (user_id, workspace_id, product_id, delta_qty, reason)
           select $1, $2, id, stock_qty, 'Stok awal' from created where stock_qty <> 0
         )
         select * from created`,
        [userId, workspaceId, ...toSqlValues(input)],
      );
      return created ?? failQuery('create product', null);
    },

    async update(id, userId, workspaceId, input) {
      return runSql(
        'update product',
        `with updated as (
           update public.products
           set name = $4, sku = $5, unit = $6, stock_qty = $7,
               min_stock_threshold = $8, buy_price = $9, sell_price = $10
           where id = $3
             and user_id = $1
             and workspace_id = $2
             and stock_qty = $11
           returning ${PRODUCT_COLUMNS}
         ), movement as (
           insert into public.stock_movements (user_id, workspace_id, product_id, delta_qty, reason)
           select $1, $2, id, stock_qty - $11, 'Diubah manual' from updated where stock_qty <> $11
         )
         select * from updated`,
        [userId, workspaceId, id, ...toSqlValues(input), input.expected_stock_qty],
      );
    },
  };
}

export const defaultProductsRepository: ProductsRepository = createProductsRepository();
