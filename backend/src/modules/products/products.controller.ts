import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { WorkspaceVariables } from '../../middleware/workspace.js';
import {
  parseCreateProductRequest,
  parseProductId,
  parseUpdateProductRequest,
} from './products.request.js';
import { toProductResource, toProductsListResource } from './products.resource.js';
import { createProduct, listProducts, updateProduct } from './products.service.js';

type ScopedContext = Context<{ Variables: WorkspaceVariables }>;

export async function handleListProducts(c: ScopedContext): Promise<Response> {
  const rows = await listProducts(c.get('user').id, c.get('workspaceId'));
  return successResponse(c, toProductsListResource(rows));
}

export async function handleCreateProduct(c: ScopedContext): Promise<Response> {
  const input = await parseCreateProductRequest(c);
  const created = await createProduct(c.get('user').id, c.get('workspaceId'), input);
  return successResponse(c, toProductResource(created), 'Produk ditambahkan.', 201);
}

export async function handleUpdateProduct(c: ScopedContext): Promise<Response> {
  const id = parseProductId(c);
  const input = await parseUpdateProductRequest(c);
  const updated = await updateProduct(id, c.get('user').id, c.get('workspaceId'), input);
  return successResponse(c, toProductResource(updated), 'Produk diperbarui.');
}
