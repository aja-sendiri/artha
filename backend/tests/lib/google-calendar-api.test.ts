import { describe, expect, test } from 'bun:test';
import {
  GoogleCalendarApiError,
  GoogleCalendarConflictError,
  buildDeterministicCalendarEventId,
  createCalendarEvent,
  listCalendarEvents,
  listCalendars,
  updateCalendarEvent,
} from '../../src/lib/google-calendar-api.js';
import { GoogleCalendarReconnectError } from '../../src/lib/google-oauth.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('google-calendar-api client', () => {
  test('generates deterministic valid base32hex lowercase event IDs', () => {
    const first = buildDeterministicCalendarEventId('draft-123');
    const second = buildDeterministicCalendarEventId('draft-123');
    const other = buildDeterministicCalendarEventId('draft-456');
    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  test('lists calendars and events with singleEvents=true and Asia/Jakarta timezone', async () => {
    const seenUrls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes('/calendarList')) {
        return jsonResponse({
          items: [
            { id: 'primary', summary: 'Utama', primary: true, accessRole: 'owner', timeZone: 'Asia/Jakarta' },
          ],
        });
      }
      return jsonResponse({
        items: [
          {
            id: 'evt12345',
            summary: 'Restock Kopi',
            location: 'Gudang A',
            start: { dateTime: '2026-12-31T09:00:00+07:00', timeZone: 'Asia/Jakarta' },
            end: { dateTime: '2026-12-31T10:00:00+07:00', timeZone: 'Asia/Jakarta' },
          },
        ],
      });
    };

    const calendars = await listCalendars('tok', fakeFetch);
    expect(calendars).toHaveLength(1);
    expect(calendars[0]?.primary).toBe(true);

    const events = await listCalendarEvents(
      'tok',
      { calendarId: 'primary', maxResults: 10, query: 'kopi' },
      fakeFetch,
    );
    expect(events[0]?.summary).toBe('Restock Kopi');
    expect(events[0]?.is_all_day).toBe(false);
    expect(seenUrls[1]).toContain('singleEvents=true');
    expect(seenUrls[1]).toContain('orderBy=startTime');
    expect(seenUrls[1]).toContain('timeZone=Asia%2FJakarta');
  });

  test('creates and updates events with sendUpdates=none and handles conflicts/scopes', async () => {
    let seenBody = '';
    const okFetch: typeof fetch = async (_input, init) => {
      seenBody = typeof init?.body === 'string' ? init.body : '';
      return jsonResponse({
        id: 'artha12345',
        summary: 'Tagihan Supplier',
        start: { date: '2027-01-05' },
        end: { date: '2027-01-06' },
      });
    };

    const created = await createCalendarEvent(
      'tok',
      {
        eventId: 'artha12345',
        summary: 'Tagihan Supplier',
        startDate: '2027-01-05',
        endDate: '2027-01-06',
      },
      okFetch,
    );
    expect(created.is_all_day).toBe(true);
    expect(JSON.parse(seenBody).id).toBe('artha12345');

    const updated = await updateCalendarEvent(
      'tok',
      { eventId: 'artha12345', summary: 'Tagihan Supplier (Revisi)' },
      okFetch,
    );
    expect(updated.id).toBe('artha12345');

    await expect(
      createCalendarEvent(
        'tok',
        { summary: 'Dup', startDate: '2027-01-05', endDate: '2027-01-06' },
        async () => jsonResponse({ error: { message: 'Already exists' } }, 409),
      ),
    ).rejects.toBeInstanceOf(GoogleCalendarConflictError);

    await expect(
      listCalendars('tok', async () =>
        jsonResponse(
          { error: { status: 'PERMISSION_DENIED', errors: [{ reason: 'insufficientPermissions' }] } },
          403,
        ),
      ),
    ).rejects.toBeInstanceOf(GoogleCalendarReconnectError);

    await expect(
      listCalendars('tok', async () => jsonResponse({ error: { message: 'rate limit' } }, 429)),
    ).rejects.toBeInstanceOf(GoogleCalendarApiError);
  });
});
