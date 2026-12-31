import { createHash } from 'node:crypto';
import { z } from 'zod';
import { GoogleCalendarReconnectError } from './google-oauth.js';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const TIMEOUT_MS = 30_000;
export const DEFAULT_CALENDAR_TIMEZONE = 'Asia/Jakarta';
const BASE32HEX_ALPHABET = '0123456789abcdefghijklmnopqrstuv';

const calendarListItemSchema = z.object({
  id: z.string().min(1),
  summary: z.string().optional().default('Kalender'),
  description: z.string().optional(),
  timeZone: z.string().optional(),
  primary: z.boolean().optional().default(false),
  accessRole: z.string().optional().default('reader'),
});

const calendarListResponseSchema = z.object({
  items: z.array(calendarListItemSchema).optional().default([]),
});

const calendarEventDateTimeSchema = z.object({
  date: z.string().optional(),
  dateTime: z.string().optional(),
  timeZone: z.string().optional(),
});

const calendarEventSchema = z.object({
  id: z.string().min(1),
  status: z.string().optional(),
  summary: z.string().optional().default('(Tanpa judul)'),
  description: z.string().optional(),
  location: z.string().optional(),
  htmlLink: z.string().optional(),
  start: calendarEventDateTimeSchema.optional(),
  end: calendarEventDateTimeSchema.optional(),
  updated: z.string().optional(),
});

const calendarEventsListResponseSchema = z.object({
  items: z.array(calendarEventSchema).optional().default([]),
  nextPageToken: z.string().optional(),
});

const googleErrorResponseSchema = z.object({
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
      status: z.string().optional(),
      errors: z
        .array(
          z.object({
            reason: z.string().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

export interface CalendarListItem {
  readonly id: string;
  readonly summary: string;
  readonly description: string | null;
  readonly time_zone: string;
  readonly primary: boolean;
  readonly access_role: string;
}

export interface CalendarEventItem {
  readonly id: string;
  readonly status: string;
  readonly summary: string;
  readonly description: string | null;
  readonly location: string | null;
  readonly html_link: string | null;
  readonly start: string | null;
  readonly end: string | null;
  readonly is_all_day: boolean;
  readonly time_zone: string | null;
  readonly updated: string | null;
}

export interface CreateCalendarEventInput {
  readonly calendarId?: string | undefined;
  readonly eventId?: string | undefined;
  readonly summary: string;
  readonly description?: string | null | undefined;
  readonly location?: string | null | undefined;
  readonly startDateTime?: string | null | undefined;
  readonly endDateTime?: string | null | undefined;
  readonly startDate?: string | null | undefined;
  readonly endDate?: string | null | undefined;
  readonly timeZone?: string | undefined;
}

export interface UpdateCalendarEventInput {
  readonly calendarId?: string | undefined;
  readonly eventId: string;
  readonly summary?: string | undefined;
  readonly description?: string | null | undefined;
  readonly location?: string | null | undefined;
  readonly startDateTime?: string | null | undefined;
  readonly endDateTime?: string | null | undefined;
  readonly startDate?: string | null | undefined;
  readonly endDate?: string | null | undefined;
  readonly timeZone?: string | undefined;
}

export class GoogleCalendarApiError extends Error {
  public readonly status: number;

  public constructor(status: number, message: string) {
    super(message);
    this.name = 'GoogleCalendarApiError';
    this.status = status;
  }
}

export class GoogleCalendarConflictError extends GoogleCalendarApiError {
  public constructor(message = 'Event dengan ID tersebut sudah ada di Google Calendar.') {
    super(409, message);
    this.name = 'GoogleCalendarConflictError';
  }
}

function encodeBase32HexLower(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32HEX_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32HEX_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function buildDeterministicCalendarEventId(seed: string): string {
  const digest = createHash('sha256').update(`artha-gcal:${seed}`, 'utf8').digest();
  return `artha${encodeBase32HexLower(digest)}`.slice(0, 56);
}

function isSafeCalendarId(id: string): boolean {
  return id.trim().length > 0 && id.length <= 255 && !/[\r\n]/.test(id);
}

function isSafeEventId(id: string): boolean {
  return /^[a-z0-9_-]{5,1024}$/i.test(id);
}

function mapEvent(raw: z.infer<typeof calendarEventSchema>): CalendarEventItem {
  const isAllDay = Boolean(raw.start?.date && !raw.start?.dateTime);
  return {
    id: raw.id,
    status: raw.status ?? 'confirmed',
    summary: raw.summary,
    description: raw.description ?? null,
    location: raw.location ?? null,
    html_link: raw.htmlLink ?? null,
    start: raw.start?.dateTime ?? raw.start?.date ?? null,
    end: raw.end?.dateTime ?? raw.end?.date ?? null,
    is_all_day: isAllDay,
    time_zone: raw.start?.timeZone ?? raw.end?.timeZone ?? null,
    updated: raw.updated ?? null,
  };
}

function isInsufficientScopeBody(body: unknown): boolean {
  const parsed = googleErrorResponseSchema.safeParse(body);
  if (!parsed.success || parsed.data.error === undefined) {
    return false;
  }
  const err = parsed.data.error;
  if (err.status === 'PERMISSION_DENIED') {
    const reasons = (err.errors ?? []).map((item) => item.reason ?? '');
    if (
      reasons.some(
        (reason) =>
          reason === 'insufficientPermissions' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
      )
    ) {
      return true;
    }
  }
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('insufficient authentication scopes') || msg.includes('insufficient permissions');
}

async function calendarFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const response = await fetchImpl(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status === 401) {
    throw new GoogleCalendarReconnectError();
  }
  if (response.status === 403) {
    const cloned: unknown = await response.clone().json().catch(() => null);
    if (isInsufficientScopeBody(cloned)) {
      throw new GoogleCalendarReconnectError();
    }
    throw new GoogleCalendarApiError(
      403,
      'Akses ke Google Calendar ditolak atau batas kuota tercapai.',
    );
  }
  if (response.status === 429) {
    throw new GoogleCalendarApiError(
      429,
      'Terlalu banyak permintaan ke Google Calendar. Coba lagi sebentar.',
    );
  }
  if (response.status === 409) {
    throw new GoogleCalendarConflictError();
  }
  if (!response.ok) {
    throw new GoogleCalendarApiError(
      response.status,
      `Google Calendar API gagal dengan status ${response.status}.`,
    );
  }
  return response;
}

export function validateCalendarEventTimes(
  input: {
    readonly startDateTime?: string | null | undefined;
    readonly endDateTime?: string | null | undefined;
    readonly startDate?: string | null | undefined;
    readonly endDate?: string | null | undefined;
  },
  requireBoth: boolean,
): string | null {
  const hasStartDt = typeof input.startDateTime === 'string' && input.startDateTime.trim() !== '';
  const hasEndDt = typeof input.endDateTime === 'string' && input.endDateTime.trim() !== '';
  const hasStartDate = typeof input.startDate === 'string' && input.startDate.trim() !== '';
  const hasEndDate = typeof input.endDate === 'string' && input.endDate.trim() !== '';
  const hasAny = hasStartDt || hasEndDt || hasStartDate || hasEndDate;

  if (!hasAny) {
    return requireBoth
      ? 'Isi pasangan start_date_time & end_date_time atau start_date & end_date.'
      : null;
  }
  if ((hasStartDt || hasEndDt) && (hasStartDate || hasEndDate)) {
    return 'Jangan mencampur format tanggal seharian (start_date/end_date) dengan format jam (start_date_time/end_date_time).';
  }
  if (hasStartDt || hasEndDt) {
    if (!hasStartDt || !hasEndDt) {
      return 'Pasangan start_date_time dan end_date_time wajib diisi keduanya.';
    }
    const startMs = Date.parse(input.startDateTime!.trim());
    const endMs = Date.parse(input.endDateTime!.trim());
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      return 'Format waktu RFC 3339 pada event Google Calendar tidak valid.';
    }
    if (endMs <= startMs) {
      return 'Waktu selesai harus setelah waktu mulai.';
    }
    return null;
  }
  if (!hasStartDate || !hasEndDate) {
    return 'Pasangan start_date dan end_date wajib diisi keduanya.';
  }
  if (input.endDate!.trim() <= input.startDate!.trim()) {
    return 'Tanggal selesai harus setelah tanggal mulai.';
  }
  return null;
}

function buildEventTimePayload(input: {
  readonly startDateTime?: string | null | undefined;
  readonly endDateTime?: string | null | undefined;
  readonly startDate?: string | null | undefined;
  readonly endDate?: string | null | undefined;
  readonly timeZone?: string | undefined;
}): { readonly start?: Record<string, string>; readonly end?: Record<string, string> } {
  const timeZone = input.timeZone ?? DEFAULT_CALENDAR_TIMEZONE;
  const result: { start?: Record<string, string>; end?: Record<string, string> } = {};
  if (typeof input.startDate === 'string' && input.startDate.trim() !== '') {
    result.start = { date: input.startDate.trim() };
  } else if (typeof input.startDateTime === 'string' && input.startDateTime.trim() !== '') {
    result.start = { dateTime: input.startDateTime.trim(), timeZone };
  }
  if (typeof input.endDate === 'string' && input.endDate.trim() !== '') {
    result.end = { date: input.endDate.trim() };
  } else if (typeof input.endDateTime === 'string' && input.endDateTime.trim() !== '') {
    result.end = { dateTime: input.endDateTime.trim(), timeZone };
  }
  return result;
}

export async function listCalendars(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarListItem[]> {
  const params = new URLSearchParams({
    fields: 'items(id,summary,description,timeZone,primary,accessRole)',
  });
  const response = await calendarFetch(
    accessToken,
    `/users/me/calendarList?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
  const parsed = calendarListResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new GoogleCalendarApiError(502, 'Respons daftar kalender Google tidak valid.');
  }
  return parsed.data.items.map((item) => ({
    id: item.id,
    summary: item.summary,
    description: item.description ?? null,
    time_zone: item.timeZone ?? DEFAULT_CALENDAR_TIMEZONE,
    primary: item.primary,
    access_role: item.accessRole,
  }));
}

export interface ListCalendarEventsOptions {
  readonly calendarId?: string | undefined;
  readonly timeMin?: string | undefined;
  readonly timeMax?: string | undefined;
  readonly query?: string | undefined;
  readonly maxResults?: number | undefined;
  readonly timeZone?: string | undefined;
}

export async function listCalendarEvents(
  accessToken: string,
  options: ListCalendarEventsOptions = {},
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarEventItem[]> {
  const calendarId = options.calendarId?.trim() || 'primary';
  if (!isSafeCalendarId(calendarId)) {
    throw new GoogleCalendarApiError(400, 'ID kalender tidak valid.');
  }
  const maxResults = Math.min(Math.max(1, options.maxResults ?? 20), 50);
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(maxResults),
    timeZone: options.timeZone ?? DEFAULT_CALENDAR_TIMEZONE,
  });
  if (options.timeMin !== undefined && options.timeMin.trim() !== '') {
    params.set('timeMin', options.timeMin.trim());
  }
  if (options.timeMax !== undefined && options.timeMax.trim() !== '') {
    params.set('timeMax', options.timeMax.trim());
  }
  if (options.query !== undefined && options.query.trim() !== '') {
    params.set('q', options.query.trim());
  }
  const response = await calendarFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    { method: 'GET' },
    fetchImpl,
  );
  const parsed = calendarEventsListResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new GoogleCalendarApiError(502, 'Respons daftar event Google Calendar tidak valid.');
  }
  return parsed.data.items.map(mapEvent);
}

export async function createCalendarEvent(
  accessToken: string,
  input: CreateCalendarEventInput,
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarEventItem> {
  const calendarId = input.calendarId?.trim() || 'primary';
  if (!isSafeCalendarId(calendarId)) {
    throw new GoogleCalendarApiError(400, 'ID kalender tidak valid.');
  }
  const times = buildEventTimePayload(input);
  if (times.start === undefined || times.end === undefined) {
    throw new GoogleCalendarApiError(400, 'Waktu mulai dan selesai event wajib diisi.');
  }
  const body: Record<string, unknown> = {
    summary: input.summary.trim(),
    start: times.start,
    end: times.end,
  };
  if (input.eventId !== undefined && isSafeEventId(input.eventId)) {
    body.id = input.eventId.toLowerCase();
  }
  if (input.description !== undefined && input.description !== null) {
    body.description = input.description;
  }
  if (input.location !== undefined && input.location !== null) {
    body.location = input.location;
  }
  const response = await calendarFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=none`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    fetchImpl,
  );
  const parsed = calendarEventSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new GoogleCalendarApiError(502, 'Respons pembuatan event Google Calendar tidak valid.');
  }
  return mapEvent(parsed.data);
}

export async function updateCalendarEvent(
  accessToken: string,
  input: UpdateCalendarEventInput,
  fetchImpl: typeof fetch = fetch,
): Promise<CalendarEventItem> {
  const calendarId = input.calendarId?.trim() || 'primary';
  if (!isSafeCalendarId(calendarId) || !isSafeEventId(input.eventId)) {
    throw new GoogleCalendarApiError(400, 'ID kalender atau event tidak valid.');
  }
  const body: Record<string, unknown> = {};
  if (input.summary !== undefined) {
    body.summary = input.summary.trim();
  }
  if (input.description !== undefined) {
    body.description = input.description ?? '';
  }
  if (input.location !== undefined) {
    body.location = input.location ?? '';
  }
  const times = buildEventTimePayload(input);
  if (times.start !== undefined) {
    body.start = times.start;
  }
  if (times.end !== undefined) {
    body.end = times.end;
  }
  const response = await calendarFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(input.eventId)}?sendUpdates=none`,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    },
    fetchImpl,
  );
  const parsed = calendarEventSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new GoogleCalendarApiError(502, 'Respons pembaruan event Google Calendar tidak valid.');
  }
  return mapEvent(parsed.data);
}
