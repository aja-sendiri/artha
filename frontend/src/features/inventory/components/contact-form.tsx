import { useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { saveContact } from '@/features/inventory/api/inventory-api';
import { InventoryField, InventoryForm } from '@/features/inventory/components/inventory-form';
import type { InventoryFormSlotProps } from '@/features/inventory/components/inventory-section';
import type { Contact } from '@/features/inventory/types/schema';

export function ContactForm({ item, workspaceId, ...actions }: InventoryFormSlotProps<Contact>) {
  const [type, setType] = useState<Contact['type']>(item?.type ?? 'supplier');
  const [name, setName] = useState(item?.name ?? '');
  const [phone, setPhone] = useState(item?.phone ?? '');
  const [email, setEmail] = useState(item?.email ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');

  async function handleSave(): Promise<string> {
    return (await saveContact(workspaceId, item, { type, name, phone, email, notes })).name;
  }

  return (
    <InventoryForm onSave={handleSave} {...actions}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-type" className="text-sm font-medium text-foreground">
          Jenis
        </label>
        <Select
          value={type}
          onValueChange={(value) => setType(value === 'customer' ? 'customer' : 'supplier')}
        >
          <SelectTrigger
            id="contact-type"
            className="w-full cursor-pointer data-[size=default]:h-11 sm:data-[size=default]:h-9"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="supplier">Pemasok</SelectItem>
            <SelectItem value="customer">Pelanggan</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <InventoryField
        id="contact-name"
        label="Nama"
        maxLength={150}
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <InventoryField
        id="contact-email"
        label="Email (opsional)"
        type="email"
        maxLength={254}
        hint="Dipakai untuk mengirim pesanan, tagihan, dan pesan yang Anda setujui."
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <InventoryField
        id="contact-phone"
        label="Telepon (opsional)"
        type="tel"
        maxLength={30}
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-notes" className="text-sm font-medium text-foreground">
          Catatan (opsional)
        </label>
        <Textarea
          id="contact-notes"
          maxLength={500}
          rows={3}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
    </InventoryForm>
  );
}
