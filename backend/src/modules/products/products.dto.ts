export interface ProductInputDto {
  readonly name: string;
  readonly sku: string | null;
  readonly unit: string;
  readonly stock_qty: number;
  readonly min_stock_threshold: number;
  readonly buy_price: number;
  readonly sell_price: number;
}

export interface UpdateProductDto extends ProductInputDto {
  readonly expected_stock_qty: number;
}

export interface ProductRowDto extends ProductInputDto {
  readonly id: string;
}

export interface ProductsRepository {
  list(userId: string, workspaceId: string): Promise<ProductRowDto[]>;
  exists(id: string, userId: string, workspaceId: string): Promise<boolean>;
  create(userId: string, workspaceId: string, input: ProductInputDto): Promise<ProductRowDto>;
  update(
    id: string,
    userId: string,
    workspaceId: string,
    input: UpdateProductDto,
  ): Promise<ProductRowDto | null>;
}
