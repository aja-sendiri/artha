import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import { getSupabaseAdmin } from '../../lib/supabase.js';
import type { ApprovalsRepository } from '../approvals/approvals.dto.js';
import { supabaseApprovalsRepository } from '../approvals/approvals.repository.js';
import type { ContactInputDto, ContactRowDto, ContactsRepository } from './contacts.dto.js';

type AuditRecorder = Pick<ApprovalsRepository, 'recordAuditLog'>;

const CONTACT_COLUMNS = 'id, type, name, phone, email, notes';

const MAX_CONTACTS = 1000;

const contactRowSchema = z.object({
  id: z.string(),
  type: z.enum(['supplier', 'customer']),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
});

function failQuery(action: string, message: string): never {
  console.error(`Failed to ${action}:`, message);
  throw new AppException(500, 'Terjadi kesalahan pada server. Silakan coba lagi.');
}

export const supabaseContactsRepository: ContactsRepository = {
  async list(userId, workspaceId) {
    const { data, error } = await getSupabaseAdmin()
      .from('contacts')
      .select(CONTACT_COLUMNS)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .limit(MAX_CONTACTS);
    if (error !== null) failQuery('list contacts', error.message);

    const parsed = z.array(contactRowSchema).safeParse(data);
    if (!parsed.success) failQuery('parse contacts', parsed.error.message);
    return parsed.data;
  },

  async create(userId, workspaceId, input) {
    const { data, error } = await getSupabaseAdmin()
      .from('contacts')
      .insert({ ...input, user_id: userId, workspace_id: workspaceId })
      .select(CONTACT_COLUMNS)
      .single();
    if (error !== null) failQuery('create contact', error.message);
    return contactRowSchema.parse(data);
  },

  async update(id, userId, workspaceId, input) {
    const { data, error } = await getSupabaseAdmin()
      .from('contacts')
      .update(input)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('workspace_id', workspaceId)
      .select(CONTACT_COLUMNS)
      .maybeSingle();
    if (error !== null) failQuery('update contact', error.message);
    return data === null ? null : contactRowSchema.parse(data);
  },
};

export async function listContacts(
  userId: string,
  workspaceId: string,
  repo: ContactsRepository = supabaseContactsRepository,
): Promise<ContactRowDto[]> {
  return repo.list(userId, workspaceId);
}

export async function createContact(
  userId: string,
  workspaceId: string,
  input: ContactInputDto,
  repo: ContactsRepository = supabaseContactsRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
): Promise<ContactRowDto> {
  const created = await repo.create(userId, workspaceId, input);
  await audit.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'contact',
    entity_id: created.id,
    event: 'contact_created',
    metadata: { name: created.name },
  });
  return created;
}

export async function updateContact(
  id: string,
  userId: string,
  workspaceId: string,
  input: ContactInputDto,
  repo: ContactsRepository = supabaseContactsRepository,
  audit: AuditRecorder = supabaseApprovalsRepository,
): Promise<ContactRowDto> {
  const updated = await repo.update(id, userId, workspaceId, input);
  if (updated === null) {
    throw new AppException(404, 'Kontak tidak ditemukan.');
  }
  await audit.recordAuditLog({
    user_id: userId,
    workspace_id: workspaceId,
    entity_type: 'contact',
    entity_id: id,
    event: 'contact_updated',
    metadata: { name: updated.name },
  });
  return updated;
}
