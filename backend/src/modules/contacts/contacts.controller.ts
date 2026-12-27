import type { Context } from 'hono';
import { successResponse } from '../../helpers/response.js';
import type { WorkspaceVariables } from '../../middleware/workspace.js';
import { parseContactId, parseContactRequest } from './contacts.request.js';
import { toContactResource, toContactsListResource } from './contacts.resource.js';
import { createContact, listContacts, updateContact } from './contacts.service.js';

type ScopedContext = Context<{ Variables: WorkspaceVariables }>;

export async function handleListContacts(c: ScopedContext): Promise<Response> {
  const rows = await listContacts(c.get('user').id, c.get('workspaceId'));
  return successResponse(c, toContactsListResource(rows));
}

export async function handleCreateContact(c: ScopedContext): Promise<Response> {
  const input = await parseContactRequest(c);
  const created = await createContact(c.get('user').id, c.get('workspaceId'), input);
  return successResponse(c, toContactResource(created), 'Kontak ditambahkan.', 201);
}

export async function handleUpdateContact(c: ScopedContext): Promise<Response> {
  const id = parseContactId(c);
  const input = await parseContactRequest(c);
  const updated = await updateContact(id, c.get('user').id, c.get('workspaceId'), input);
  return successResponse(c, toContactResource(updated), 'Kontak diperbarui.');
}
