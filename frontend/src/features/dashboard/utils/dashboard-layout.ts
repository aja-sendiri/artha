import {
  horizontalCompactor,
  verticalCompactor,
  type Compactor,
} from 'react-grid-layout';
import {
  DASHBOARD_WIDGET_IDS,
  type DashboardLayoutItem,
  type DashboardLayoutState,
  type DashboardWidgetId,
} from '@/features/dashboard/types/schema';

export const waterflowCompactor: Compactor = {
  type: 'horizontal',
  allowOverlap: false,
  compact(layout, cols) {
    const vertically = verticalCompactor.compact(layout, cols);
    const horizontally = horizontalCompactor.compact(vertically, cols);
    return verticalCompactor.compact(horizontally, cols);
  },
};

export interface DashboardWidgetConstraints {
  readonly minW: number;
  readonly maxW: number;
  readonly minH: number;
  readonly maxH: number;
  readonly isResizable: boolean;
}

export function getWidgetConstraints(
  widgetId: DashboardWidgetId,
  breakpoint: 'lg' | 'md',
): DashboardWidgetConstraints {
  if (widgetId === 'quick-actions') {
    const span = breakpoint === 'lg' ? 4 : 2;
    return { minW: span, maxW: span, minH: 1, maxH: 1, isResizable: false };
  }
  return { minW: 1, maxW: 2, minH: 2, maxH: 4, isResizable: true };
}

export const DEFAULT_DASHBOARD_LAYOUT_STATE: DashboardLayoutState = {
  lg: [
    { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 2 },
    { i: 'kpi-executed', x: 1, y: 0, w: 1, h: 2 },
    { i: 'kpi-files', x: 2, y: 0, w: 1, h: 2 },
    { i: 'kpi-chats', x: 3, y: 0, w: 1, h: 2 },
    { i: 'quick-actions', x: 0, y: 2, w: 4, h: 1 },
    { i: 'pending-drafts', x: 0, y: 3, w: 2, h: 2 },
    { i: 'recent-activity', x: 2, y: 3, w: 2, h: 2 },
  ],
  md: [
    { i: 'kpi-pending', x: 0, y: 0, w: 1, h: 2 },
    { i: 'kpi-executed', x: 1, y: 0, w: 1, h: 2 },
    { i: 'kpi-files', x: 0, y: 2, w: 1, h: 2 },
    { i: 'kpi-chats', x: 1, y: 2, w: 1, h: 2 },
    { i: 'quick-actions', x: 0, y: 4, w: 2, h: 1 },
    { i: 'pending-drafts', x: 0, y: 5, w: 2, h: 2 },
    { i: 'recent-activity', x: 0, y: 7, w: 2, h: 2 },
  ],
  hidden: [],
};

const VALID_WIDGET_ID_SET = new Set<string>(DASHBOARD_WIDGET_IDS);

function isWidgetId(value: string): value is DashboardWidgetId {
  return VALID_WIDGET_ID_SET.has(value);
}

function clampItem(
  item: DashboardLayoutItem,
  breakpoint: 'lg' | 'md',
): DashboardLayoutItem {
  const maxCols = breakpoint === 'lg' ? 4 : 2;
  const constraint = getWidgetConstraints(item.i, breakpoint);
  const w = Math.min(constraint.maxW, Math.max(constraint.minW, Math.round(item.w)));
  const h = Math.min(constraint.maxH, Math.max(constraint.minH, Math.round(item.h)));
  const x = Math.min(Math.max(0, maxCols - w), Math.max(0, Math.round(item.x)));
  const y = Math.max(0, Math.round(item.y));
  return { i: item.i, x, y, w, h };
}

function mergeBreakpointItems(
  saved: readonly DashboardLayoutItem[],
  defaults: readonly DashboardLayoutItem[],
  breakpoint: 'lg' | 'md',
): DashboardLayoutItem[] {
  const byId = new Map<DashboardWidgetId, DashboardLayoutItem>();
  for (const item of saved) {
    if (!isWidgetId(item.i) || byId.has(item.i)) {
      continue;
    }
    byId.set(item.i, clampItem(item, breakpoint));
  }
  return defaults.map((fallback) => byId.get(fallback.i) ?? { ...fallback });
}

export function resolveDashboardLayoutState(
  saved: DashboardLayoutState | null | undefined,
): DashboardLayoutState {
  if (saved === null || saved === undefined) {
    return {
      lg: DEFAULT_DASHBOARD_LAYOUT_STATE.lg.map((item) => ({ ...item })),
      md: DEFAULT_DASHBOARD_LAYOUT_STATE.md.map((item) => ({ ...item })),
      hidden: [],
    };
  }
  const hiddenSet = new Set<DashboardWidgetId>();
  for (const id of saved.hidden) {
    if (isWidgetId(id)) {
      hiddenSet.add(id);
    }
  }
  return {
    lg: mergeBreakpointItems(saved.lg, DEFAULT_DASHBOARD_LAYOUT_STATE.lg, 'lg'),
    md: mergeBreakpointItems(saved.md, DEFAULT_DASHBOARD_LAYOUT_STATE.md, 'md'),
    hidden: Array.from(hiddenSet),
  };
}

export function toggleWidgetVisibility(
  current: DashboardLayoutState,
  widgetId: DashboardWidgetId,
  visible: boolean,
): DashboardLayoutState {
  const hiddenSet = new Set<DashboardWidgetId>(current.hidden);
  if (visible) {
    hiddenSet.delete(widgetId);
  } else {
    hiddenSet.add(widgetId);
  }
  return {
    lg: current.lg,
    md: current.md,
    hidden: Array.from(hiddenSet),
  };
}

export function mergeVisibleUpdates(
  current: DashboardLayoutState,
  breakpoint: 'lg' | 'md',
  updatedVisible: readonly {
    readonly i: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[],
): DashboardLayoutState {
  const hiddenSet = new Set<DashboardWidgetId>(current.hidden);
  const updateMap = new Map<DashboardWidgetId, DashboardLayoutItem>();
  for (const item of updatedVisible) {
    if (!isWidgetId(item.i)) {
      continue;
    }
    updateMap.set(item.i, clampItem({ i: item.i, x: item.x, y: item.y, w: item.w, h: item.h }, breakpoint));
  }
  const merged = current[breakpoint].map((item) => updateMap.get(item.i) ?? item);
  const visibleMerged = merged.filter((item) => !hiddenSet.has(item.i));
  const maxCols = breakpoint === 'lg' ? 4 : 2;
  const compacted = waterflowCompactor.compact(
    visibleMerged.map((item) => ({ ...item })),
    maxCols,
  );
  const compactedMap = new Map<DashboardWidgetId, DashboardLayoutItem>();
  for (const item of compacted) {
    if (isWidgetId(item.i)) {
      compactedMap.set(item.i, clampItem({ i: item.i, x: item.x, y: item.y, w: item.w, h: item.h }, breakpoint));
    }
  }
  const nextList = merged.map((item) => compactedMap.get(item.i) ?? item);
  return {
    ...current,
    [breakpoint]: nextList,
  };
}

function areItemListsEqual(
  left: readonly DashboardLayoutItem[],
  right: readonly DashboardLayoutItem[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }
  for (let idx = 0; idx < left.length; idx += 1) {
    const a = left[idx];
    const b = right[idx];
    if (
      a === undefined ||
      b === undefined ||
      a.i !== b.i ||
      a.x !== b.x ||
      a.y !== b.y ||
      a.w !== b.w ||
      a.h !== b.h
    ) {
      return false;
    }
  }
  return true;
}

export function areLayoutsEqual(
  left: DashboardLayoutState,
  right: DashboardLayoutState,
): boolean {
  if (left.hidden.length !== right.hidden.length) {
    return false;
  }
  for (let idx = 0; idx < left.hidden.length; idx += 1) {
    if (left.hidden[idx] !== right.hidden[idx]) {
      return false;
    }
  }
  return areItemListsEqual(left.lg, right.lg) && areItemListsEqual(left.md, right.md);
}
