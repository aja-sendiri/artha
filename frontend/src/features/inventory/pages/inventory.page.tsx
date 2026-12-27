import { PackageIcon, UsersIcon } from 'lucide-react';
import { useQueryState } from 'nuqs';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { PageHeader } from '@/components/custom/page-header';
import { getContacts, getProducts } from '@/features/inventory/api/inventory-api';
import { ContactForm } from '@/features/inventory/components/contact-form';
import { ContactRow, ProductRow } from '@/features/inventory/components/inventory-rows';
import { InventorySection } from '@/features/inventory/components/inventory-section';
import { ProductForm } from '@/features/inventory/components/product-form';
import { useWorkspace } from '@/features/workspaces';
import { createEnumFilterParser } from '@/lib/url-state';

const INVENTORY_TABS = ['products', 'contacts'] as const;
type InventoryTab = (typeof INVENTORY_TABS)[number];

const inventoryTabParser = createEnumFilterParser(INVENTORY_TABS, 'products');

const TAB_ITEMS: readonly DataTabItem<InventoryTab>[] = [
  { value: 'products', label: 'Produk' },
  { value: 'contacts', label: 'Kontak' },
];

export function InventoryPage() {
  const { activeWorkspaceId } = useWorkspace();
  const [tab, setTab] = useQueryState('tab', inventoryTabParser);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Stok & Kontak"
        description="Data yang dibaca Artha saat menyusun draf pesanan, tagihan, dan perubahan stok."
      />
      <DataTabs value={tab} onValueChange={(next) => void setTab(next)} tabs={TAB_ITEMS}>
        {activeWorkspaceId !== null && tab === 'products' ? (
          <InventorySection
            key={activeWorkspaceId}
            workspaceId={activeWorkspaceId}
            noun="produk"
            icon={PackageIcon}
            emptyDescription="Tambahkan produk pertama agar Artha bisa memeriksa stok dan harga."
            formDescription="Perubahan stok tercatat di riwayat."
            load={getProducts}
            getSearchValues={(product) => [product.name, product.sku]}
            renderRow={(product) => <ProductRow product={product} />}
            Form={ProductForm}
          />
        ) : null}
        {activeWorkspaceId !== null && tab === 'contacts' ? (
          <InventorySection
            key={activeWorkspaceId}
            workspaceId={activeWorkspaceId}
            noun="kontak"
            icon={UsersIcon}
            emptyDescription="Tambahkan pemasok atau pelanggan agar Artha bisa menyiapkan pesan untuk mereka."
            formDescription="Simpan pemasok dan pelanggan usaha Anda."
            load={getContacts}
            getSearchValues={(contact) => [contact.name, contact.email, contact.phone]}
            renderRow={(contact) => <ContactRow contact={contact} />}
            Form={ContactForm}
          />
        ) : null}
      </DataTabs>
    </div>
  );
}
