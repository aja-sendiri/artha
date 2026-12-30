import { ListPagination } from '@/components/custom/list-pagination';
import {
  FILES_PAGE_LIMITS,
  MAX_FILES_OFFSET,
  type FilesUrlLimit,
} from '@/features/files/hooks/files-url-state';

export interface FilesPaginationProps {
  readonly total: number;
  readonly page: number;
  readonly limit: FilesUrlLimit;
  readonly isBusy?: boolean;
  readonly onPageChange: (nextPage: number) => void;
  readonly onLimitChange: (nextLimit: FilesUrlLimit) => void;
}

export function FilesPagination(props: FilesPaginationProps) {
  return (
    <ListPagination
      {...props}
      limits={FILES_PAGE_LIMITS}
      itemLabel="file"
      ariaLabel="Navigasi halaman file"
      limitAriaLabel="Jumlah file per halaman"
      maxOffset={MAX_FILES_OFFSET}
    />
  );
}
