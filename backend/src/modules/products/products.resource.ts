import type { ProductRowDto } from './products.dto.js';

export type ProductResource = ProductRowDto;

export interface ProductsListResource {
  readonly items: ProductResource[];
}

export function toProductResource(row: ProductRowDto): ProductResource {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    stock_qty: row.stock_qty,
    min_stock_threshold: row.min_stock_threshold,
    buy_price: row.buy_price,
    sell_price: row.sell_price,
  };
}

export function toProductsListResource(rows: readonly ProductRowDto[]): ProductsListResource {
  return { items: rows.map(toProductResource) };
}
