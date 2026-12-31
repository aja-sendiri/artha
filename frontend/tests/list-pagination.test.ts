import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListPagination } from '@/components/custom/list-pagination';
import { scheduledTasksStatusParser } from '@/features/scheduled-tasks/hooks/useScheduledTasksUrlState';
import { skillsUrlParsers } from '@/features/skills/hooks/useSkillsUrlState';
import {
  clampPage,
  computeMaxReachablePage,
  computePageRange,
  computeTotalPages,
  resolveClampedPageToSync,
  slicePageItems,
} from '@/lib/url-state';

describe('shared pagination helpers and ListPagination', () => {
  test('computes totals, clamped pages, ranges, and client slices', () => {
    expect(computeTotalPages(0, 20)).toBe(0);
    expect(computeTotalPages(45, 20)).toBe(3);
    expect(computeMaxReachablePage(50_000, 50, 10_000)).toBe(201);
    expect(clampPage(99, 20, 45)).toBe(3);
    expect(clampPage(-2, 20, 45)).toBe(1);
    expect(computePageRange(45, 3, 20)).toEqual({ start: 41, end: 45 });
    expect(computePageRange(45, 4, 20)).toBeNull();
    expect(slicePageItems([1, 2, 3, 4, 5], 2, 2)).toEqual([3, 4]);
    expect(slicePageItems([1, 2, 3], 99, 2)).toEqual([3]);
  });

  test('hides when total fits on the smallest page size and supports fixed page size mode', () => {
    const hiddenHtml = renderToStaticMarkup(
      createElement(ListPagination, {
        total: 20,
        page: 1,
        limit: 20,
        onPageChange: () => {},
        onLimitChange: () => {},
      }),
    );
    expect(hiddenHtml).toBe('');

    const fixedHtml = renderToStaticMarkup(
      createElement(ListPagination, {
        total: 25,
        page: 2,
        limit: 10,
        limits: [10],
        itemLabel: 'email',
        onPageChange: () => {},
      }),
    );
    expect(fixedHtml).toContain('11-20');
    expect(fixedHtml).toContain('25');
    expect(fixedHtml).toContain('email');
    expect(fixedHtml).not.toContain('per halaman');
    expect(fixedHtml).toContain('Sebelumnya');
    expect(fixedHtml).toContain('Berikutnya');
  });

  test('standardizes skills URL parsers and scheduled-tasks status parser', () => {
    expect(skillsUrlParsers.q.parse('  rekap\n\tmaring  ')).toBe('rekap maring');
    expect(skillsUrlParsers.q.parse('x'.repeat(120)).length).toBe(100);
    expect(skillsUrlParsers.page.parse('3')).toBe(3);
    expect(skillsUrlParsers.limit.parse('50')).toBe(50);
    expect(skillsUrlParsers.limit.parse('999')).toBeNull();

    expect(scheduledTasksStatusParser.parse('paused')).toBe('paused');
    expect(scheduledTasksStatusParser.parse('error')).toBe('error');
    expect(scheduledTasksStatusParser.parse('invalid')).toBeNull();
  });

  test('resolves clamped page URL sync only when data is ready and page is stale', () => {
    expect(
      resolveClampedPageToSync({ page: 99, limit: 20, total: 0, ready: false }),
    ).toBeNull();
    expect(
      resolveClampedPageToSync({ page: 99, limit: 20, total: 0, ready: true }),
    ).toBe(1);
    expect(
      resolveClampedPageToSync({ page: 99, limit: 20, total: 15, ready: true }),
    ).toBe(1);
    expect(
      resolveClampedPageToSync({ page: 99, limit: 20, total: 45, ready: true }),
    ).toBe(3);
    expect(
      resolveClampedPageToSync({ page: 3, limit: 20, total: 45, ready: true }),
    ).toBeNull();
    expect(
      resolveClampedPageToSync({ page: 0, limit: 20, total: 45, ready: true }),
    ).toBe(1);
  });
});
