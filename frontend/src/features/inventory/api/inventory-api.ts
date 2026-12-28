import {
  isContact,
  isContactsList,
  isProduct,
  isProductsList,
  type Contact,
  type ContactBody,
  type Product,
  type ProductBody,
} from '@/features/inventory/types/schema';
import { apiRequest } from '@/lib/api-client';

function buildSaveOptions(id: string | null, body: unknown, workspaceId: string) {
  return {
    method: id === null ? 'POST' : 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    workspaceId,
  };
}

export async function getProducts(workspaceId: string, signal: AbortSignal): Promise<Product[]> {
  return (await apiRequest('/api/products', isProductsList, { workspaceId, signal })).items;
}

export async function getContacts(workspaceId: string, signal: AbortSignal): Promise<Contact[]> {
  return (await apiRequest('/api/contacts', isContactsList, { workspaceId, signal })).items;
}

export async function saveProduct(
  workspaceId: string,
  current: Product | null,
  body: ProductBody,
): Promise<Product> {
  const path = current === null ? '' : `/${encodeURIComponent(current.id)}`;
  return apiRequest(
    `/api/products${path}`,
    isProduct,
    buildSaveOptions(
      current?.id ?? null,
      current === null ? body : { ...body, expected_stock_qty: current.stock_qty },
      workspaceId,
    ),
  );
}

export async function saveContact(
  workspaceId: string,
  current: Contact | null,
  body: ContactBody,
): Promise<Contact> {
  const path = current === null ? '' : `/${encodeURIComponent(current.id)}`;
  return apiRequest(
    `/api/contacts${path}`,
    isContact,
    buildSaveOptions(current?.id ?? null, body, workspaceId),
  );
}
