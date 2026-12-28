import type { Context } from 'hono';
import { z } from 'zod';
import { AppException } from '../../exceptions/app-exception.js';
import type { ContactInputDto } from './contacts.dto.js';

const contactSchema = z.strictObject({
  type: z.enum(['supplier', 'customer'], 'Jenis kontak harus pemasok atau pelanggan.'),
  name: z
    .string('Nama kontak wajib diisi.')
    .trim()
    .min(1, 'Nama kontak wajib diisi.')
    .max(150, 'Nama kontak maksimal 150 karakter.'),
  phone: z
    .string('Nomor telepon harus berupa teks.')
    .trim()
    .max(30, 'Nomor telepon maksimal 30 karakter.')
    .regex(/^[0-9+() .-]*$/, 'Nomor telepon hanya boleh berisi angka dan tanda + ( ) - .')
    .nullable()
    .transform((value) => value || null),
  email: z
    .string('Email harus berupa teks.')
    .trim()
    .max(254, 'Email maksimal 254 karakter.')
    .pipe(z.union([z.literal(''), z.email()], 'Format email tidak valid.'))
    .nullable()
    .transform((value) => value || null),
  notes: z
    .string('Catatan harus berupa teks.')
    .trim()
    .max(500, 'Catatan maksimal 500 karakter.')
    .nullable()
    .transform((value) => value || null),
});

export function parseContactId(c: Context): string {
  const parsed = z.uuid().safeParse(c.req.param('id'));
  if (!parsed.success) {
    throw new AppException(400, 'ID kontak harus berupa UUID yang valid.');
  }
  return parsed.data;
}

export async function parseContactRequest(c: Context): Promise<ContactInputDto> {
  const parsed = contactSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    throw new AppException(400, parsed.error.issues[0]?.message ?? 'Data kontak tidak valid.');
  }
  return parsed.data;
}
