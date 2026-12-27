import type { ContactRowDto } from './contacts.dto.js';

export type ContactResource = ContactRowDto;

export interface ContactsListResource {
  readonly items: ContactResource[];
}

export function toContactResource(row: ContactRowDto): ContactResource {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
  };
}

export function toContactsListResource(rows: readonly ContactRowDto[]): ContactsListResource {
  return { items: rows.map(toContactResource) };
}
