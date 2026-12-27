import type { Context } from 'hono';
import { AppException } from '../../exceptions/app-exception.js';
import {
  dashboardLayoutStateSchema,
  dashboardRangeSchema,
  type DashboardLayoutState,
  type DashboardRange,
} from './dashboard.dto.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_JSON_DEPTH = 6;
const MAX_JSON_NODES = 256;

function inspectObjectSafety(root: unknown): boolean {
  const stack: Array<{ readonly value: unknown; readonly depth: number }> = [
    { value: root, depth: 0 },
  ];
  let visitedNodes = 0;

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) {
      continue;
    }
    visitedNodes += 1;
    if (visitedNodes > MAX_JSON_NODES || current.depth > MAX_JSON_DEPTH) {
      return false;
    }
    const { value, depth } = current;
    if (typeof value !== 'object' || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const entry of value) {
        stack.push({ value: entry, depth: depth + 1 });
      }
      continue;
    }
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        return false;
      }
      stack.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
  return true;
}

export function parseDashboardRangeQuery(c: Context): DashboardRange {
  const raw = c.req.query('range');
  if (raw === undefined || raw.trim() === '') {
    return '24h';
  }
  const parsed = dashboardRangeSchema.safeParse(raw.trim());
  if (!parsed.success) {
    throw new AppException(400, 'Rentang waktu harus berupa 24h, 3d, atau 7d.');
  }
  return parsed.data;
}

export async function parseUpdateDashboardLayoutRequest(
  c: Context,
): Promise<DashboardLayoutState> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new AppException(400, 'Body permintaan harus berupa JSON valid.');
  }

  if (!inspectObjectSafety(body)) {
    throw new AppException(400, 'Struktur tata letak tidak valid.');
  }

  const parsed = dashboardLayoutStateSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppException(400, 'Data tata letak dashboard tidak valid.');
  }
  return parsed.data;
}
