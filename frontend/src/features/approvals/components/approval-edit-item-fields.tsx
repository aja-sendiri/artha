import { Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ApprovalEditItem } from '@/features/approvals/utils/approval-edit';

export interface ApprovalEditItemFieldsProps {
  readonly items: readonly ApprovalEditItem[];
  readonly isStock: boolean;
  readonly onChange: (
    index: number,
    patch: Partial<Pick<ApprovalEditItem, 'name' | 'qty' | 'unitPrice' | 'reason'>>,
  ) => void;
  readonly onRemove: (index: number) => void;
}

const LABEL_CLASS = 'flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted-foreground';
const INPUT_CLASS = 'h-11 text-foreground sm:h-9';

export function ApprovalEditItemFields({
  items,
  isStock,
  onChange,
  onRemove,
}: ApprovalEditItemFieldsProps) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-foreground">Item</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {items.map((item) => (
          <li key={item.index} className="flex flex-col gap-3 p-3">
            <div className="flex items-end gap-2">
              {item.canRename ? (
                <label className={`${LABEL_CLASS} flex-1`}>
                  Nama item
                  <Input
                    value={item.name}
                    onChange={(event) => onChange(item.index, { name: event.target.value })}
                    maxLength={200}
                    required
                    className={INPUT_CLASS}
                  />
                </label>
              ) : (
                <p className="min-w-0 flex-1 self-center text-sm font-medium break-words text-foreground">
                  {item.label}
                </p>
              )}
              {items.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onRemove(item.index)}
                  aria-label={`Hapus ${item.label}`}
                  className="size-11 shrink-0 text-destructive hover:text-destructive sm:size-9"
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className={LABEL_CLASS}>
                {isStock ? 'Perubahan stok' : 'Jumlah'}
                {item.unit !== null && ` (${item.unit})`}
                <Input
                  type="number"
                  inputMode={isStock ? 'text' : 'decimal'}
                  min={isStock ? undefined : 0}
                  step="any"
                  value={item.qty}
                  onChange={(event) => onChange(item.index, { qty: event.target.value })}
                  required
                  className={INPUT_CLASS}
                />
              </label>
              {isStock ? (
                <label className={LABEL_CLASS}>
                  Alasan
                  <Input
                    value={item.reason}
                    onChange={(event) => onChange(item.index, { reason: event.target.value })}
                    maxLength={300}
                    className={INPUT_CLASS}
                  />
                </label>
              ) : (
                <label className={LABEL_CLASS}>
                  Harga satuan (Rp)
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={item.unitPrice}
                    onChange={(event) => onChange(item.index, { unitPrice: event.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
