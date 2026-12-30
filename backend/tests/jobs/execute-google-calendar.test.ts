import { describe, expect, test } from 'bun:test';
import { executeGoogleCalendarDraftAction } from '../../src/jobs/handlers/execute-google-calendar.js';
import type { ExecutableDraftRow } from '../../src/jobs/handlers/execute-approval.dto.js';
import { GoogleCalendarConflictError } from '../../src/lib/google-calendar-api.js';
import {
  CALENDAR_EVENTS_OWNED_SCOPE,
  CALENDAR_LIST_READONLY_SCOPE,
} from '../../src/lib/google-oauth.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DRAFT_ID = '55555555-5555-4555-8555-555555555555';

function makeDraft(overrides: Partial<ExecutableDraftRow> = {}): ExecutableDraftRow {
  return {
    id: DRAFT_ID,
    user_id: USER_ID,
    workspace_id: WS_ID,
    action_type: 'google_calendar_event_create',
    title: 'Jadwal restock kopi',
    summary: 'Pengingat restock',
    payload: {
      summary: 'Restock Kopi',
      start_date_time: '2027-01-02T09:00:00+07:00',
      end_date_time: '2027-01-02T10:00:00+07:00',
    },
    total_amount: null,
    status: 'executing',
    contact_id: null,
    context_file_id: null,
    session_id: null,
    message_id: null,
    agent_run_id: null,
    retry_count: 0,
    ...overrides,
  } as ExecutableDraftRow;
}

describe('executeGoogleCalendarDraftAction', () => {
  test('creates event with deterministic idempotency ID and treats 409 as already created', async () => {
    let seenEventId = '';
    const connRepo = {
      find: async () => ({
        email: 'toko@example.com',
        refresh_token_encrypted: 'enc',
        granted_scopes: [CALENDAR_EVENTS_OWNED_SCOPE, CALENDAR_LIST_READONLY_SCOPE],
        target_workspace_id: WS_ID,
        default_calendar_id: 'primary',
        needs_reconnect: false,
        last_error: null,
      }),
      save: async () => undefined,
      updateSettings: async () => null,
      markReconnect: async () => undefined,
      remove: async () => undefined,
    };

    const created = await executeGoogleCalendarDraftAction(makeDraft(), USER_ID, WS_ID, {
      connRepo,
      decryptToken: () => 'refresh',
      refreshAccessToken: async () => 'access',
      createEvent: async (_tok, input) => {
        seenEventId = input.eventId ?? '';
        return {
          id: seenEventId,
          status: 'confirmed',
          summary: input.summary,
          description: null,
          location: null,
          html_link: 'https://calendar.google.com/event?eid=abc',
          start: input.startDateTime ?? null,
          end: input.endDateTime ?? null,
          is_all_day: false,
          time_zone: 'Asia/Jakarta',
          updated: null,
        };
      },
    });
    expect(seenEventId).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(created.eventId).toBe(seenEventId);

    const idempotent = await executeGoogleCalendarDraftAction(makeDraft(), USER_ID, WS_ID, {
      connRepo,
      decryptToken: () => 'refresh',
      refreshAccessToken: async () => 'access',
      createEvent: async () => {
        throw new GoogleCalendarConflictError();
      },
    });
    expect(idempotent.eventId).toBe(seenEventId);

    await expect(
      executeGoogleCalendarDraftAction(
        makeDraft({
          payload: {
            summary: 'Restock Kopi',
            start_date_time: '2027-01-02T11:00:00+07:00',
            end_date_time: '2027-01-02T10:00:00+07:00',
          },
        }),
        USER_ID,
        WS_ID,
        {
          connRepo,
          decryptToken: () => 'refresh',
          refreshAccessToken: async () => 'access',
        },
      ),
    ).rejects.toThrow();

    await expect(
      executeGoogleCalendarDraftAction(
        makeDraft({
          payload: {
            summary: 'Restock Kopi',
            start_date: '2027-01-02',
            start_date_time: '2027-01-02T09:00:00+07:00',
            end_date_time: '2027-01-02T10:00:00+07:00',
          },
        }),
        USER_ID,
        WS_ID,
        {
          connRepo,
          decryptToken: () => 'refresh',
          refreshAccessToken: async () => 'access',
        },
      ),
    ).rejects.toThrow();
  });
});
