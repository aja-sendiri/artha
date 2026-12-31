import { useState } from 'react';
import { PackageIcon, PlusIcon, UsersIcon } from 'lucide-react';
import { DataTabs, type DataTabItem } from '@/components/custom/data-tabs';
import { PageHeader } from '@/components/custom/page-header';
import { Button } from '@/components/ui/button';
import { getContacts, getProducts } from '@/features/inventory/api/inventory-api';
import { ContactForm } from '@/features/inventory/components/contact-form';
import { ContactRow, ProductRow } from '@/features/inventory/components/inventory-rows';
import { InventorySection } from '@/features/inventory/components/inventory-section';
import { ProductForm } from '@/features/inventory/components/product-form';
import {
  useInventoryUrlState,
  type InventoryTab,
} from '@/features/inventory/hooks/useInventoryUrlState';
import { useWorkspace } from '@/features/workspaces';

const TAB_ITEMS: readonly DataTabItem<InventoryTab>[] = [
  { value: 'products', label: 'Produk' },
  { value: 'contacts', label: 'Kontak' },
];

export function InventoryPage() {
  const { activeWorkspaceId } = useWorkspace();
  const {
    tab,
    productSearch,
    productPage,
    productLimit,
    setTab,
    setProductSearch,
    setProductPage,
    setProductLimit,
  } = useInventoryUrlState();

  const [createTrigger, setCreateTrigger] = useState(0);
  const addLabel = tab === 'products' ? 'Tambah produk' : 'Tambah kontak';

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <PageHeader
        title="Stok & Kontak"
        description="Data yang dibaca Artha saat menyusun draf pesanan, tagihan, dan perubahan stok."
        trailing={
          <Button
            type="button"
            disabled={activeWorkspaceId === null}
            onClick={() => setCreateTrigger((current) => current + 1)}
            className="min-h-11 cursor-pointer disabled:cursor-not-allowed sm:min-h-9"
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            {addLabel}
          </Button>
        }
      />
      <DataTabs value={tab} onValueChange={setTab} tabs={TAB_ITEMS}>
        {activeWorkspaceId !== null && tab === 'products' ? (
          <InventorySection
            key={`products:${activeWorkspaceId}`}
            workspaceId={activeWorkspaceId}
            noun="produk"
            icon={PackageIcon}
            emptyDescription="Tambahkan produk pertama agar Artha bisa memeriksa stok dan harga."
            formDescription="Perubahan stok tercatat di riwayat."
            load={getProducts}
            getSearchValues={(product) => [product.name, product.sku]}
            renderRow={(product) => <ProductRow product={product} />}
            Form={ProductForm}
            createTrigger={createTrigger}
            searchQuery={productSearch}
            onSearchQueryChange={setProductSearch}
            page={productPage}
            limit={productLimit}
            onPageChange={setProductPage}
            onLimitChange={setProductLimit}
          />
        ) : null}
        {activeWorkspaceId !== null && tab === 'contacts' ? (
          <InventorySection
            key={`contacts:${activeWorkspaceId}`}
            workspaceId={activeWorkspaceId}
            noun="kontak"
            icon={UsersIcon}
            emptyDescription="Tambahkan pemasok atau pelanggan agar Artha bisa menyiapkan pesan untuk mereka."
            formDescription="Simpan pemasok dan pelanggan usaha Anda."
            load={getContacts}
            getSearchValues={(contact) => [contact.name, contact.email, contact.phone]}
            renderRow={(contact) => <ContactRow contact={contact} />}
            Form={ContactForm}
            createTrigger={createTrigger}
          />
        ) : null}
      </DataTabs>
    </div>
  );
}
