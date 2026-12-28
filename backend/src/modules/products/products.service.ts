import { AppException } from '../../exceptions/app-exception.js';
import type { ApprovalsRepository } from '../approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../approvals/approvals.repository.js';
import type {
  ProductInputDto,
  ProductRowDto,
  ProductsRepository,
  UpdateProductDto,
} from './products.dto.js';
import { defaultProductsRepository } from './products.repository.js';

type AuditRecorder = Pick<ApprovalsRepository, 'recordAuditLog'>;

export async function listProducts(
  userId: string,
  workspaceId: string,
  repo: ProductsRepository = defaultProductsRepository,
): Promise<ProductRowDto[]> {
  return repo.list(userId, workspaceId);
}

export async function createProduct(
  userId: string,
  workspaceId: string,
  input: ProductInputDto,
  repo: ProductsRepository = defaultProductsRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
): Promise<ProductRowDto> {
  const created = await repo.create(userId, workspaceId, input);
  await audit.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'product',
    entity_id: created.id,
    event: 'product_created',
    metadata: { name: created.name },
  });
  return created;
}

export async function updateProduct(
  id: string,
  userId: string,
  workspaceId: string,
  input: UpdateProductDto,
  repo: ProductsRepository = defaultProductsRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
): Promise<ProductRowDto> {
  const updated = await repo.update(id, userId, workspaceId, input);
  if (updated === null) {
    if (await repo.exists(id, userId, workspaceId)) {
      throw new AppException(
        409,
        'Stok produk ini baru saja berubah. Tutup formulir, lalu buka lagi untuk melihat stok terbaru.',
      );
    }
    throw new AppException(404, 'Produk tidak ditemukan.');
  }

  await audit.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'product',
    entity_id: id,
    event: 'product_updated',
    metadata: {
      name: updated.name,
      ...(updated.stock_qty !== input.expected_stock_qty
        ? { stock_before: input.expected_stock_qty, stock_after: updated.stock_qty }
        : {}),
    },
  });
  return updated;
}
