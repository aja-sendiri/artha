import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FieldLabel } from '@/components/custom/field-label';
import {
  filterSkillTagSuggestions,
  formatSkillCommand,
} from '@/lib/skill-tag-helpers';
import {
  applyHourDigit,
  applyMinuteDigit,
  parseTimeInput,
  snapMinuteToStep,
  stepHourValue,
  stepMinuteValue,
} from '@/lib/time-format';
import {
  scheduledTaskModeSchema,
  scheduledTaskResourceSchema,
  scheduledTaskRunResourceSchema,
} from '@/features/scheduled-tasks/types/schema';
import {
  buildConversationLink,
  buildPresetCronExpr,
  countTasksByStatus,
  detectClientTimezone,
  formatRunDateTime,
  formatScheduleSummary,
  getRunStatusMeta,
  getTaskStatusMeta,
  groupRunsByDate,
  parseCronClockParts,
} from '@/features/scheduled-tasks/utils/schedule-presets';
import { SIDEBAR_NAV_ITEMS } from '@/config/navigation';

describe('scheduled-tasks frontend schemas & presets', () => {
  test('sidebar registers Otomasi directly under Dashboard with bot icon', () => {
    const ordered = [...SIDEBAR_NAV_ITEMS].sort((a, b) => a.order - b.order);
    expect(ordered[0]?.id).toBe('dashboard');
    expect(ordered[1]?.id).toBe('scheduled-tasks');
    expect(ordered[1]?.label).toBe('Otomasi');
    expect(ordered[1]?.icon).toBe('bot');
    expect(ordered[1]?.path).toBe('/scheduled-tasks');
  });

  test('HITL mode schema rejects auto and allow', () => {
    expect(scheduledTaskModeSchema.safeParse('manual').success).toBe(true);
    expect(scheduledTaskModeSchema.safeParse('plan').success).toBe(true);
    expect(scheduledTaskModeSchema.safeParse('auto').success).toBe(false);
    expect(scheduledTaskModeSchema.safeParse('allow').success).toBe(false);
  });

  test('builds standard 5-part cron expressions from presets', () => {
    expect(
      buildPresetCronExpr({ preset: 'daily', hour: 8, minute: 30, weekday: 1, dayOfMonth: 1, customCron: '' }),
    ).toBe('30 8 * * *');
    expect(
      buildPresetCronExpr({ preset: 'weekdays', hour: 9, minute: 0, weekday: 1, dayOfMonth: 1, customCron: '' }),
    ).toBe('0 9 * * 1-5');
    expect(
      buildPresetCronExpr({ preset: 'weekly', hour: 7, minute: 15, weekday: 3, dayOfMonth: 1, customCron: '' }),
    ).toBe('15 7 * * 3');
    expect(
      buildPresetCronExpr({ preset: 'monthly', hour: 10, minute: 0, weekday: 1, dayOfMonth: 25, customCron: '' }),
    ).toBe('0 10 25 * *');
  });

  test('formats concise Bahasa Indonesia schedule summaries without timezone clutter', () => {
    expect(
      formatScheduleSummary({
        schedule_type: 'cron',
        cron_expr: '0 8 * * *',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Jakarta',
      }),
    ).toBe('Harian, 08:00');

    expect(
      formatScheduleSummary({
        schedule_type: 'cron',
        cron_expr: '30 9 * * 1-5',
        interval_minutes: null,
        run_at: null,
        timezone: 'Asia/Makassar',
      }),
    ).toBe('Sen-Jum, 09:30');

    expect(
      formatScheduleSummary({
        schedule_type: 'interval',
        cron_expr: null,
        interval_minutes: 180,
        run_at: null,
        timezone: 'Asia/Jakarta',
      }),
    ).toBe('Setiap 3 jam');
  });

  test('parses 24h time picker inputs and snaps minutes to 5-minute steps', () => {
    expect(snapMinuteToStep(47, 5)).toBe(45);
    expect(snapMinuteToStep(58, 5)).toBe(55);
    expect(parseTimeInput('930', 5)).toEqual({ hour: 9, minute: 30 });
    expect(parseTimeInput('09:47', 5)).toEqual({ hour: 9, minute: 45 });
    expect(parseTimeInput('14.08', 5)).toEqual({ hour: 14, minute: 10 });
    expect(parseTimeInput('25:00', 5)).toBeNull();
    expect(parseTimeInput('', 5)).toBeNull();
  });

  test('detects a non-empty client timezone', () => {
    expect(detectClientTimezone().length).toBeGreaterThan(0);
  });

  test('formats run datetime as dd MMM yyyy, HH:mm and groups runs by date', () => {
    expect(formatRunDateTime('2026-12-28T02:48:00.000Z', 'Asia/Jakarta')).toContain('09:48');

    const baseRun = scheduledTaskRunResourceSchema.parse({
      id: '22222222-2222-4222-8222-222222222222',
      task_id: '11111111-1111-4111-8111-111111111111',
      agent_run_id: null,
      conversation_id: null,
      job_id: null,
      trigger_type: 'run_now',
      scheduled_for: null,
      status: 'completed',
      drafts_created: 0,
      summary: 'Selesai.',
      error_message: null,
      started_at: '2026-12-28T02:48:00.000Z',
      completed_at: null,
      created_at: '2026-12-28T02:48:00.000Z',
    });

    const groups = groupRunsByDate(
      [
        baseRun,
        { ...baseRun, id: 'a', started_at: '2026-12-27T02:48:00.000Z' },
        { ...baseRun, id: 'b', started_at: '2026-12-25T02:48:00.000Z' },
      ],
      new Date('2026-12-28T05:00:00.000Z'),
    );

    expect(groups.map((g) => g.label)).toEqual(['Hari Ini', 'Kemarin', '25 Desember 2026']);
  });

  test('validates task and run API resources including multi-skill skill_ids', () => {
    const task = scheduledTaskResourceSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      skill_id: '33333333-3333-4333-8333-333333333333',
      skill_ids: [
        '33333333-3333-4333-8333-333333333333',
        '44444444-4444-4444-8444-444444444444',
      ],
      name: 'Cek Stok Harian',
      description: '',
      prompt: 'Ringkas stok menipis.',
      mode: 'manual',
      schedule_type: 'cron',
      cron_expr: '0 8 * * *',
      interval_minutes: null,
      run_at: null,
      timezone: 'Asia/Jakarta',
      status: 'active',
      next_run_at: '2026-12-28T01:00:00.000Z',
      last_run_at: null,
      last_status: null,
      consecutive_failures: 0,
      max_failures: 3,
      notify_on_complete: true,
      notify_on_failure: true,
      created_at: '2026-12-27T01:00:00.000Z',
      updated_at: '2026-12-27T01:00:00.000Z',
    });

    const run = scheduledTaskRunResourceSchema.parse({
      id: '22222222-2222-4222-8222-222222222222',
      task_id: task.id,
      agent_run_id: null,
      conversation_id: '33333333-3333-4333-8333-333333333333',
      job_id: null,
      trigger_type: 'run_now',
      scheduled_for: null,
      status: 'completed',
      drafts_created: 1,
      summary: 'Ditemukan 1 stok menipis.',
      error_message: null,
      started_at: null,
      completed_at: null,
      created_at: '2026-12-27T01:00:00.000Z',
    });

    expect(task.skill_ids).toHaveLength(2);
    expect(countTasksByStatus([task])).toEqual({
      all: 1,
      active: 1,
      paused: 0,
      completed: 0,
      error: 0,
    });
    expect(getTaskStatusMeta(task.status).label).toBe('Aktif');
    expect(getRunStatusMeta(run.status).label).toBe('Selesai');
    expect(buildConversationLink(run.conversation_id ?? '')).toBe(
      '/chat?c=33333333-3333-4333-8333-333333333333',
    );
  });

  test('preserves midnight (0) hour and Sunday (0) weekday when parsing cron parts', () => {
    expect(parseCronClockParts('0 0 1 * 0')).toEqual({
      minute: 0,
      hour: 0,
      dayOfMonth: 1,
      weekday: 0,
    });
    expect(parseCronClockParts('30 9 15 * 5')).toEqual({
      minute: 30,
      hour: 9,
      dayOfMonth: 15,
      weekday: 5,
    });
  });

  test('groups runs using the task timezone instead of browser local timezone', () => {
    const baseRun = scheduledTaskRunResourceSchema.parse({
      id: '22222222-2222-4222-8222-222222222222',
      task_id: '11111111-1111-4111-8111-111111111111',
      agent_run_id: null,
      conversation_id: null,
      job_id: null,
      trigger_type: 'run_now',
      scheduled_for: null,
      status: 'completed',
      drafts_created: 0,
      summary: 'Selesai.',
      error_message: null,
      started_at: '2026-12-27T15:30:00.000Z',
      completed_at: null,
      created_at: '2026-12-27T15:30:00.000Z',
    });

    const groupsWit = groupRunsByDate(
      [baseRun],
      new Date('2026-12-27T20:00:00.000Z'),
      'Asia/Jayapura',
    );
    expect(groupsWit.map((g) => g.label)).toEqual(['Hari Ini']);

    const groupsWib = groupRunsByDate(
      [baseRun],
      new Date('2026-12-27T20:00:00.000Z'),
      'Asia/Jakarta',
    );
    expect(groupsWib.map((g) => g.label)).toEqual(['Kemarin']);
  });
});

describe('form design system, skill autocomplete & segmented time helpers', () => {
  test('FieldLabel renders red asterisk only when required', () => {
    const requiredHtml = renderToStaticMarkup(
      createElement(FieldLabel, { htmlFor: 'name', required: true }, 'Nama jadwal'),
    );
    expect(requiredHtml).toContain('text-destructive');
    expect(requiredHtml).toContain('*');
    expect(requiredHtml).toContain('aria-hidden="true"');

    const optionalHtml = renderToStaticMarkup(
      createElement(FieldLabel, { htmlFor: 'desc' }, 'Deskripsi'),
    );
    expect(optionalHtml).not.toContain('text-destructive');
    expect(optionalHtml).not.toContain('*');
  });

  test('filterSkillTagSuggestions stays empty until typed, matches /command slugs, and formats commands', () => {
    const options = [
      { value: '1', label: 'Draf Pembelian', slug: 'draf-po', description: 'Buat PO supplier' },
      { value: '2', label: 'Cek Stok', slug: 'stok', description: 'Pantau barang menipis' },
      { value: '3', label: 'Rekap Kas', slug: 'update-kas', description: 'Laporan arus harian' },
    ];

    expect(formatSkillCommand(options[1]!)).toBe('/stok');
    expect(formatSkillCommand({ label: 'Fallback', slug: '/custom' })).toBe('/custom');
    expect(formatSkillCommand({ label: 'Tanpa Slug' })).toBe('Tanpa Slug');

    expect(filterSkillTagSuggestions(options, [], '')).toEqual([]);
    expect(filterSkillTagSuggestions(options, [], '   ')).toEqual([]);
    expect(filterSkillTagSuggestions(options, ['1'], '/').map((item) => item.value)).toEqual(['2', '3']);
    expect(filterSkillTagSuggestions(options, [], '/st').map((item) => item.value)).toEqual(['2']);
    expect(filterSkillTagSuggestions(options, [], 'update').map((item) => item.value)).toEqual(['3']);
    expect(filterSkillTagSuggestions(options, [], 'Draf Pembelian')).toEqual([]);
    expect(filterSkillTagSuggestions(options, [], 'supplier')).toEqual([]);
    expect(filterSkillTagSuggestions(options, ['1'], 'draf-po')).toEqual([]);
  });

  test('segmented 24h time helpers clamp digits, auto-advance hours, and wrap steps cleanly', () => {
    expect(stepHourValue(23, 1)).toBe(0);
    expect(stepHourValue(0, -1)).toBe(23);
    expect(stepMinuteValue(55, 1, 5)).toBe(0);
    expect(stepMinuteValue(0, -1, 5)).toBe(55);
    expect(stepMinuteValue(48, 1, 5)).toBe(55);

    expect(applyHourDigit('', '9')).toEqual({ hour: 9, nextBuffer: '', advance: true });
    expect(applyHourDigit('', '1')).toEqual({ hour: 1, nextBuffer: '1', advance: false });
    expect(applyHourDigit('1', '4')).toEqual({ hour: 14, nextBuffer: '', advance: true });
    expect(applyHourDigit('2', '9')).toEqual({ hour: 9, nextBuffer: '', advance: true });
    expect(applyHourDigit('2', '1')).toEqual({ hour: 21, nextBuffer: '', advance: true });
    expect(applyHourDigit('', 'a')).toBeNull();

    expect(applyMinuteDigit('', '7', 5)).toEqual({ minute: 5, nextBuffer: '', complete: true });
    expect(applyMinuteDigit('', '3', 5)).toEqual({ minute: 3, nextBuffer: '3', complete: false });
    expect(applyMinuteDigit('3', '5', 5)).toEqual({ minute: 35, nextBuffer: '', complete: true });
    expect(applyMinuteDigit('3', '2', 5)).toEqual({ minute: 30, nextBuffer: '', complete: true });
    expect(applyMinuteDigit('5', '9', 5)).toEqual({ minute: 55, nextBuffer: '', complete: true });
    expect(applyMinuteDigit('', 'x', 5)).toBeNull();
  });
});
