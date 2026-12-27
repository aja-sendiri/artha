import { useCallback } from 'react';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { DASHBOARD_RANGES, type DashboardRange } from '@/features/dashboard/types/schema';

export const dashboardRangeParser = parseAsStringLiteral(DASHBOARD_RANGES).withDefault('24h');

export interface UseDashboardRangeUrlResult {
  readonly range: DashboardRange;
  readonly setRange: (nextRange: DashboardRange) => void;
}

export function useDashboardRangeUrl(): UseDashboardRangeUrlResult {
  const [range, setRangeState] = useQueryState('range', dashboardRangeParser);

  const setRange = useCallback(
    (nextRange: DashboardRange) => {
      void setRangeState(nextRange, {
        history: 'replace',
        shallow: true,
        clearOnDefault: true,
      });
    },
    [setRangeState],
  );

  return { range, setRange };
}
