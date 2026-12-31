import { StatusBadge } from '@/components/custom/status-badge';
import { Badge } from '@/components/ui/badge';
import { formatRupiahId } from '@/features/approvals';
import type { Contact, Product } from '@/features/inventory/types/schema';
import { formatAmount } from '@/features/inventory/utils/inventory-format';

export function ProductRow({ product }: { readonly product: Product }) {
  const isLow = product.stock_qty <= product.min_stock_threshold;
  return (
    <>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium break-words text-foreground transition-colors duration-150 group-hover:text-primary motion-reduce:transition-none">
          {product.name}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {product.sku !== null ? `${product.sku} · ` : ''}
          Beli {formatRupiahId(product.buy_price)} · Jual {formatRupiahId(product.sell_price)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-sm font-medium tabular-nums">
          {formatAmount(product.stock_qty)} {product.unit}
        </span>
        {isLow ? <StatusBadge status="pending" label="Stok menipis" /> : null}
      </span>
    </>
  );
}

export function ContactRow({ contact }: { readonly contact: Contact }) {
  const details = [contact.email, contact.phone].filter((value) => value !== null);
  return (
    <>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium break-words text-foreground transition-colors duration-150 group-hover:text-primary motion-reduce:transition-none">
          {contact.name}
        </span>
        <span className="text-xs break-words text-muted-foreground">
          {details.length > 0 ? details.join(' · ') : 'Belum ada email atau telepon'}
        </span>
      </span>
      <Badge variant="secondary">
        {contact.type === 'supplier' ? 'Pemasok' : 'Pelanggan'}
      </Badge>
    </>
  );
}
