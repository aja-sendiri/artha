import { ListPagination } from '@/components/custom/list-pagination';
import {
  APPROVAL_PAGE_LIMITS,
  MAX_APPROVALS_OFFSET,
  type ApprovalsUrlLimit,
} from '@/features/approvals/hooks/approvals-url-state';

export interface ApprovalPaginationProps {
  readonly total: number;
  readonly page: number;
  readonly limit: ApprovalsUrlLimit;
  readonly isBusy?: boolean;
  readonly onPageChange: (nextPage: number) => void;
  readonly onLimitChange: (nextLimit: ApprovalsUrlLimit) => void;
}

export function ApprovalPagination(props: ApprovalPaginationProps) {
  return (
    <ListPagination
      {...props}
      limits={APPROVAL_PAGE_LIMITS}
      itemLabel="draf"
      ariaLabel="Navigasi halaman persetujuan"
      limitAriaLabel="Jumlah draf per halaman"
      maxOffset={MAX_APPROVALS_OFFSET}
    />
  );
}
