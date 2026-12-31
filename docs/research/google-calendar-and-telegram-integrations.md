# Google Calendar & Telegram Bot API Integrations Research (2026-12-30)

Scope: Primary-source technical research covering (1) Google Calendar API v3, (2) Telegram Bot API, (3) splitting Google Drive, Sheets, and Docs (plus Webhook vs Telegram) in Artha's Integrations catalog, and (4) SVG icon sourcing and brand guidelines. Companion to [google-workspace-integrations.md](google-workspace-integrations.md) (Drive/Sheets/Docs API fundamentals, `drive.file`, Google Picker, export limits) and [integrations-ui-and-consistency.md](integrations-ui-and-consistency.md) (Google Workspace branding matrix, Gmail live-read quotas, AI connector UX).

All repository facts were verified directly against the live workspace on `2026-12-30`. External claims cite primary official documentation (Google Developers, Telegram Core, Telegram Press/Terms, Wikimedia Commons). Items marked `[verify in console]` or `[unverified]` depend on project-specific Cloud Console state or policy review and should be confirmed before production rollout.

---

## 1. Executive Summary & Scope vs Code Freeze (`2027-01-06 23:59 WIB`)

With the Tech League 2026 **code freeze on `2027-01-06 23:59 WIB`** (7 days from `2026-12-30`; see [docs/competition.md](../competition.md)), shipping full Google Calendar push channels, bidirectional Telegram AI chat, and OAuth verification before freeze introduces unnecessary regression risk.

### Core Recommendations

1. **Google Calendar API v3 (Direct REST `fetch`, zero new npm deps):**
   - Keep Calendar on a **separate OAuth grant** from both Gmail (`gmail.readonly` Restricted + `gmail.send` Sensitive) and Drive/Picker (`drive.file` Non-sensitive). Start with the narrowest Sensitive scope that fits the workflow (`calendar.events.owned` or `calendar.app.created` + `calendar.calendarlist.readonly` if only writing/reading owned or app-created reminders, or `calendar.events` if editing shared calendars).
   - **Critical OAuth revocation caveat:** Calling `https://oauth2.googleapis.com/revoke` revokes **all scopes previously granted to that Google Cloud project for that user**, not only one token. Because Gmail and Google Workspace currently share `GOOGLE_CLIENT_ID` and both call `revokeGoogleToken()`, disconnecting one connector today risks invalidating the other (details in Section 3.2 and Section 5).
   - Gate every Calendar mutation (`insert`, `patch`, `delete`) behind HITL `action_drafts` (`pending_review`), default `sendUpdates=none` unless explicitly confirmed, enforce `Asia/Jakarta` (`+07:00`) IANA `timeZone`, and supply deterministic `base32hex` event `id` values for idempotent retries.
   - **Timeline:** Defer Calendar backend execution to **post-freeze** (or keep read-only/minimal draft MVP only if existing Gmail + Drive/Sheets/Docs flows pass live QA first).
2. **Telegram Bot API (Single Artha-operated bot, webhook + Postgres deep-link nonces):**
   - Use **one Artha-operated bot** (`TELEGRAM_BOT_TOKEN` in `backend/.env`) rather than asking UMKM owners to create bots in `@BotFather` and paste bot tokens.
   - Link accounts via Telegram **Deep Linking** (`https://t.me/<bot>?start=<payload>`) with a **one-time SHA-256 hashed nonce stored in Postgres** (do not reuse the in-memory `oauth-state-nonce.ts` Map), short TTL (e.g., 10 min), and explicit `user_id` + `workspace_id` binding.
   - Receive updates via **`setWebhook`** on the existing Hono API (HTTPS port `443`, `secret_token` verified with `safeTokenEqual` from [backend/src/lib/crypto.ts](../../backend/src/lib/crypto.ts), `allowed_updates` allowlist), keeping delivery mutually exclusive from `getUpdates`.
   - For **high-impact HITL actions** (financial records, invoice/PO sends, Drive writes), send a rich summary notification to Telegram with a **`url` button deep-linking back to Artha `/approvals`** rather than approving directly in a shared Telegram group chat.
3. **Integrations Catalog Decomposition (Option A recommended):**
   - Split **Google Drive**, **Google Sheets**, and **Google Docs** into **3 separate catalog cards** in `INTEGRATIONS_CATALOG` backed by **1 shared `google_workspace_connections` `drive.file` OAuth grant** (Option A). Keep backward compatibility for `?connector=google-workspace` redirects/aliases.
   - Split **`webhook-telegram`** into two distinct catalog entries: **`telegram`** and **`webhook`**, because Telegram Bot API (single bot, deep link, outbound + interactive updates) and generic outbound HTTP webhooks (user URL, HMAC signing, SSRF defenses) have fundamentally different auth, UX, and threat models.
4. **Icons & Brand Compliance:**
   - All 5 Google SVGs already exist locally under `frontend/src/assets/integrations/`. Only **`telegram.svg` is missing**; source a clean unmodified SVG from Wikimedia Commons (`File:Telegram_2019_Logo.svg` or `File:Telegram_logo.svg`) or `telegram.org/press`, strip unneeded metadata comments from `google-calendar.svg` and `google-docs.svg` (optional hygiene without altering shapes/colors), and record Telegram trademark attribution in [docs/competition.md](../competition.md).
5. **2027 Google Workspace Platform Dates:**
   - Both **February 1, 2027** (external AI agent MCP requirement) and **April 1, 2027** (Scaled Tier billing enforcement) fall **after** Tech League 2026 judging ends (`2027-01-30`), matching the Gmail policy dates noted in [integrations-ui-and-consistency.md](integrations-ui-and-consistency.md). Plan a post-competition review of Google Workspace MCP servers vs REST APIs.

---

## 2. Current Codebase Readiness & Reusable Assets

| Area | Live File(s) Inspected | Current State & Reusability | Gaps / Caveats for Calendar & Telegram |
| :--- | :--- | :--- | :--- |
| **OAuth & Token Lifecycle** | [backend/src/lib/google-oauth.ts](../../backend/src/lib/google-oauth.ts) | Parameterized `buildGoogleAuthUrlWithOptions()` and `exchangeGoogleCodeWithOptions()` with `access_type=offline`, `prompt=consent select_account`, Zod ID-token claim checks (`email_verified`, `iss`, `aud`), and `includeGrantedScopes` option. Already isolates `DRIVE_FILE_SCOPE` (`include_granted_scopes: false`) from Gmail. | No Calendar scopes or Calendar redirect URI helper yet. Both [gmail.service.ts](../../backend/src/modules/gmail/gmail.service.ts#L168) and [google-workspace.service.ts](../../backend/src/modules/google-workspace/google-workspace.service.ts#L213) call `revokeGoogleToken()` on the shared `GOOGLE_CLIENT_ID` (see revocation caveat in Section 3.2). |
| **Workspace Tables & Queue** | [backend/src/db/migrations/2026-12-29_084733_create_google_workspace_tables.sql](../../backend/src/db/migrations/2026-12-29_084733_create_google_workspace_tables.sql), [backend/src/jobs/worker.ts](../../backend/src/jobs/worker.ts) | `public.google_workspace_connections` (`user_id` PK, RLS enabled, `service_role` only, `refresh_token_encrypted`, `granted_scopes`, `target_workspace_id`, `needs_reconnect`, `last_error`) and `public.google_drive_files`. Already extended `action_drafts_action_type_check` (added 5 Workspace write types) and `job_queue_job_type_check` (`sync_google_file`). | Adding Calendar or Telegram requires new timestamped migrations (`-- @up` / `-- @down`, `service_role` grants) for connection/link tables, `action_drafts_action_type_check` values, and any background job types (e.g., `send_telegram_notification`). Note: live worker runs against Postgres `job_queue` (`worker.ts`), not BullMQ/Redis by default. |
| **Google Workspace Module** | [google-workspace.route.ts](../../backend/src/modules/google-workspace/google-workspace.route.ts), [google-workspace.service.ts](../../backend/src/modules/google-workspace/google-workspace.service.ts), [google-workspace.dto.ts](../../backend/src/modules/google-workspace/google-workspace.dto.ts), [google-workspace.repository.ts](../../backend/src/modules/google-workspace/google-workspace.repository.ts), [google-workspace.resource.ts](../../backend/src/modules/google-workspace/google-workspace.resource.ts) | Complete 6-file pattern with per-user rate limiting (20 req/60s), `requireAuthStrict` on mutations, encrypted state verification, `refresh_token_encrypted` stripping in `*.resource.ts`, ownership checks (`existsForOwner`), and audit logging. | `google-workspace.service.ts` is already 457 lines (above the 350-line soft target, near the 500-line hard cap). Keep Calendar and Telegram in their own backend modules (`google-calendar/`, `telegram/`) instead of bloating `google-workspace/`. |
| **Crypto & Nonces** | [backend/src/lib/crypto.ts](../../backend/src/lib/crypto.ts), [backend/src/lib/oauth-state-nonce.ts](../../backend/src/lib/oauth-state-nonce.ts) | `crypto.ts` already exports `encryptSecret`, `decryptSecret` (AES-256-GCM), `sha256Hex`, and **`safeTokenEqual`** (SHA-256 digest + `timingSafeEqual`). | `oauth-state-nonce.ts` stores consumed nonces in an **in-memory `Map`** (`MAX_CONSUMED_NONCES = 5_000`). That is acceptable for single-instance short OAuth callbacks, **not** for Telegram deep-link binding across restarts or replicas. Persist Telegram link nonces in Postgres with atomic `UPDATE ... WHERE used_at IS NULL AND expires_at > now()`. |
| **Env Config** | [backend/src/config/env.ts](../../backend/src/config/env.ts) | Loads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_ENCRYPTION_KEY`, `FRONTEND_URL` (HTTPS enforced in production), worker settings, and chat limits. | No `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, or optional separate Calendar OAuth client env vars yet. |
| **Legacy Telegram Artifacts** | `0001_initial_schema.sql`, [2026-12-22_230521_switch_notifications_channel_to_email.sql](../../backend/src/db/migrations/2026-12-22_230521_switch_notifications_channel_to_email.sql), [2026-12-23_161417_add_notification_preferences_to_profiles.sql](../../backend/src/db/migrations/2026-12-23_161417_add_notification_preferences_to_profiles.sql), `2026-12-22_152411_unify_documents_into_context_files.sql` | Early schema (`0001_initial_schema.sql`) included `profiles.telegram_chat_id`, `profiles.telegram_link_token`, `contacts.telegram_handle`, `documents.source_type = 'telegram'`, and `notifications.channel = 'telegram'` with `telegram_message_id`. Two later migrations replaced notifications channel `'telegram'` -> `'email'`, renamed `telegram_message_id` -> `email_message_id`, and dropped `profiles.telegram_chat_id` + `profiles.telegram_link_token`. | Do **not** alter those applied migrations. Add a new dedicated table (e.g., `telegram_connections` + `telegram_link_nonces`) instead of reviving columns on `profiles`, so one user can manage explicit reconnect state, chat type (`private`/`group`/`supergroup`), `needs_reconnect`, and workspace scoping cleanly. |
| **Prompt-Injection Guard** | [backend/src/modules/chat/tools/read-tools.ts](../../backend/src/modules/chat/tools/read-tools.ts#L37-L51) | `wrapUntrustedLevel2Data(source, data, maxChars)` escapes `</untrusted_data` tags and enforces a hard character cap. | Reuse for Calendar outputs (`source="google_calendar"`) and any inbound Telegram message payloads (`source="telegram"`). |
| **Integrations Catalog UI** | [integrations-catalog.ts](../../frontend/src/features/settings/components/integrations/integrations-catalog.ts), [integration-icon.tsx](../../frontend/src/features/settings/components/integrations/integration-icon.tsx), [integration-card.tsx](../../frontend/src/features/settings/components/integrations/integration-card.tsx), [integration-detail-sheet.tsx](../../frontend/src/features/settings/components/integrations/integration-detail-sheet.tsx), [integrations-section.tsx](../../frontend/src/features/settings/components/integrations/integrations-section.tsx), [useIntegrationsStatus.ts](../../frontend/src/features/settings/hooks/useIntegrationsStatus.ts) | 4 catalog IDs today: `'google-workspace'` (combined Drive/Sheets/Docs), `'gmail'`, `'google-calendar'` (`coming_soon`), `'webhook-telegram'` (`coming_soon`). `nuqs` `?connector=` drives the right-side `Sheet`. | `integration-icon.tsx` uses `BellRingIcon` fallback for `'webhook-telegram'`, and `GoogleWorkspaceProductIcons` shows Drive/Sheets/Docs chips only inside the single `'google-workspace'` sheet. `integration-detail-sheet.tsx` hardcodes `item?.id === 'google-workspace'` disconnect copy. |
| **Local SVG Assets** | `frontend/src/assets/integrations/` | Contains 5 files: `gmail.svg` (419 B), `google-calendar.svg` (2.3 KB), `google-docs.svg` (700 B), `google-drive.svg` (755 B), `google-sheets.svg` (460 B). | **Missing `telegram.svg`.** `google-calendar.svg` and `google-docs.svg` contain Adobe Illustrator generator XML comments (audit details in Section 6). |

---

## 3. Google Calendar API v3 (Primary Sources)

### 3.1 OAuth 2.0 Scopes Matrix & Verification Classification

Primary source: <https://developers.google.com/workspace/calendar/api/auth> and Google OAuth 2.0 verification guidance (<https://developers.google.com/identity/protocols/oauth2/policies>).

| Scope URI (`https://www.googleapis.com/auth/...`) | Capability Summary | Classification | CASA Tier 2 / AL1? | Fit for Artha UMKM Workflows |
| :--- | :--- | :--- | :--- | :--- |
| `calendar` | Full read, edit, share, and permanently delete all accessible calendars | **Sensitive** | No | **Too broad.** Avoid; violates least privilege. |
| `calendar.readonly` | View calendars and all events across accessible calendars | **Sensitive** | No | Use only if read-only across secondary calendars plus settings/ACL metadata is strictly needed. |
| `calendar.events` | View and edit events on all accessible calendars (no calendar sharing/deletion) | **Sensitive** | No | Good option if users want Artha to read/create events on **shared team/store calendars** as well as primary. |
| `calendar.events.owned` | View, create, edit, and delete events **only on calendars the user owns** | **Sensitive** | No | **Recommended default for read+write** on personal/store owner primary & owned secondary calendars. |
| `calendar.events.owned.readonly` | View events only on owned calendars | **Sensitive** | No | Narrowest read-only scope for owned calendars. |
| `calendar.events.readonly` | View events on all accessible calendars | **Sensitive** | No | Good read-only alternative if shared store calendars must be visible. |
| `calendar.events.freebusy` | View free/busy availability on accessible calendars (no titles/descriptions/attendees) | **Sensitive** `[verify in console]` | No | Useful only for scheduling slot checks without reading event content. |
| `calendar.freebusy` | View user's own calendar availability only | **Sensitive** `[verify in console]` | No | Minimal availability-only check; insufficient for listing supplier deliveries or invoice due dates. |
| `calendar.app.created` | Create secondary calendars and manage events **only inside app-created calendars** | **Sensitive** `[verify in console]` | No | **Best isolation option** if Artha only writes reminders into a dedicated `"Pengingat Artha"` calendar (cannot read existing user events). Verify exact Console tier badge before assuming Non-sensitive. |
| `calendar.calendars` / `calendar.calendars.readonly` | Manage or view properties of accessible calendars (and create secondary calendars for RW) | **Sensitive** | No | Only needed for creating/renaming calendars or reading calendar time zone metadata if `calendarList` is not used. |
| `calendar.calendarlist` / `calendar.calendarlist.readonly` | Manage or view the list of subscribed calendars (`calendarList.list`) | **Sensitive** | No | Pair `calendar.calendarlist.readonly` with `calendar.events.owned` so the user can choose which owned calendar receives Artha reminders. |
| `calendar.acls` / `calendar.acls.readonly` | Manage or view calendar sharing permissions (ACLs) | **Sensitive** / verify write tier `[verify in console]` | `[verify in console]` | **Do not request.** Artha does not manage calendar sharing ACLs. |
| `calendar.settings.readonly` | View Calendar user settings (e.g., default time zone, week start) | **Sensitive** | No | Optional; `calendarList.list` already returns each calendar's `timeZone`. |

Key verification rules (same baseline as [google-workspace-integrations.md](google-workspace-integrations.md)):
- **No Calendar scope is Restricted** under Google's current Workspace API docs, so Calendar alone does **not** trigger annual CASA Tier 2 / AL1 third-party lab assessment.
- **Sensitive scope verification** (~10 business days estimate, privacy policy, verified domain, scope justification, demo video) is still required for public apps beyond the 100-user cap. Note that **Testing** mode expires refresh tokens after **7 days** (for scopes beyond `openid email profile`), while **In Production (Unverified)** avoids the 7-day expiry but enforces the **100-user lifetime cap** and displays the unverified-app warning screen. Always re-consent tokens created in Testing mode after flipping to Production.

### 3.2 OAuth Grant Separation, Incremental Auth & Revocation Blast Radius

- **Isolate Calendar from Gmail and Drive/Picker:**
  - Use `include_granted_scopes: false` (mirroring `buildGoogleWorkspaceAuthUrl()` in [backend/src/lib/google-oauth.ts](../../backend/src/lib/google-oauth.ts#L120-L127)) and a dedicated callback URI (e.g., `/settings/integrations/google-calendar`) plus dedicated table `google_calendar_connections`.
  - Why: Google refresh tokens cannot be downscoped during a `refresh_token` grant. Keeping Calendar separate ensures (a) Gmail's Restricted `gmail.readonly` grant never mixes with Calendar, (b) the browser-exposed Google Picker access token carries **only** `drive.file`, and (c) disconnecting/reconnecting Calendar stays independent in Artha's DB and audit trail.
- **Critical `oauth2.googleapis.com/revoke` blast radius:**
  - Per Google's OAuth 2.0 Web Server docs (<https://developers.google.com/identity/protocols/oauth2/web-server>), revoking a token via `https://oauth2.googleapis.com/revoke` removes **all OAuth 2.0 scopes previously granted to that Google Cloud project** for that user, invalidating **all** access and refresh tokens across every client ID in that project.
  - **Codebase implication:** Today both [gmail.service.ts](../../backend/src/modules/gmail/gmail.service.ts#L168) and [google-workspace.service.ts](../../backend/src/modules/google-workspace/google-workspace.service.ts#L213) share `GOOGLE_CLIENT_ID` and call `revokeGoogleToken()` on disconnect. Disconnecting one can silently kill the other!
  - **Mitigation options:**
    1. *Pre-freeze / minimal change:* Only call `oauth2.googleapis.com/revoke` when the user has **no remaining active Google connectors** in Artha (`gmail_connections`, `google_workspace_connections`, future `google_calendar_connections`) for that `user_id` and email, and clearly disclose in the disconnect dialog that full Google-side revocation affects all Artha Google connectors under the same Google Account.
    2. *Post-freeze / strict cryptographic isolation:* Provision separate Google Cloud projects per connector class (separate consent screens and client IDs) so revoking one never touches the others (trade-off: multiplies OAuth verification reviews).

### 3.3 Core REST Endpoints for SMB / UMKM Workflows

Base URL: `https://www.googleapis.com/calendar/v3`

| Endpoint | Purpose in Artha | Key Query / Body Parameters | Operational Notes |
| :--- | :--- | :--- | :--- |
| `GET /users/me/calendarList` (`calendarList.list`) | Populate calendar picker in Settings / Sheet | `minAccessRole` (`writer`, `owner`, etc.), `showHidden` (default `false`), `syncToken`, `fields=` mask | Returns calendar `id`, `summary`, `timeZone`, `primary`, `accessRole`. When using `syncToken`, do **not** pass `minAccessRole` or `showOwnOrganizationOnly`, and do not set `showDeleted`/`showHidden` to `false`. Handle `410 GONE` by discarding token and running a full list. |
| `GET /calendars/{calendarId}/events` (`events.list`) | List supplier deliveries, due dates, restock reminders | `singleEvents=true`, `timeMin`, `timeMax`, `timeZone=Asia/Jakarta`, `orderBy=startTime`, `q`, `maxResults`, `pageToken`, `syncToken` | `orderBy=startTime` is **only valid when `singleEvents=true`**. `syncToken` is **incompatible** with `iCalUID`, `orderBy`, `privateExtendedProperty`, `q`, `sharedExtendedProperty`, `timeMin`, `timeMax`, and `updatedMin`. Handle HTTP **`410 GONE`** (`fullSyncRequired`) by clearing the stored `syncToken` and performing a fresh full sync. |
| `POST /calendars/{calendarId}/events` (`events.insert`) | Create approved reminder or delivery schedule | `sendUpdates` (`none`, `externalOnly`, `all`), `id` (optional `base32hex`), `summary`, `description`, `start`, `end`, `recurrence`, `reminders`, `attendees` | Recommended default: `sendUpdates=none` unless the user explicitly approves sending guest invites. |
| `POST /calendars/{calendarId}/events/import` (`events.import`) | Idempotent import/sync of an event with an external `iCalUID` | Required **`iCalUID`** (RFC 5545), `start`, `end`, `recurrence`, `reminders` | Creates a private copy preserving `iCalUID`; useful when syncing external invoice due-date records repeatedly without duplicating events (compare with `events.insert` + custom `id` below). |
| `PATCH /calendars/{calendarId}/events/{eventId}` (`events.patch`) | Reschedule or update notes on an approved event | `sendUpdates`, partial JSON body (`start`, `end`, `summary`, `description`, `status`) | Prefer `patch` over `update` (`PUT`) so unspecified fields (attendees, conferenceData, custom reminders) are not wiped. Store `etag` or `updated` in `action_drafts.payload` for staleness checks (`If-Match` header or pre-patch `events.get`). |
| `DELETE /calendars/{calendarId}/events/{eventId}` (`events.delete`) | Cancel an approved event | `sendUpdates` | Gate strictly behind manual HITL approval; never expose silent bulk deletion. |
| `POST /freeBusy` (`freebusy.query`) | Check availability windows before proposing meeting/delivery slots | `timeMin` (required RFC 3339), `timeMax` (required RFC 3339), `timeZone` (default `UTC`), `items: [{ id }]`, `groupExpansionMax` (max **100**), `calendarExpansionMax` (max **50**) | Returns busy `[start, end]` intervals only, keeping prompts concise and minimizing exposed event details. |
| `POST /calendars/{calendarId}/events/watch` (`events.watch`) | Optional push notifications for external edits | `id` (UUID), `type: "web_hook"`, `address` (HTTPS URL), `token` (verification secret), `expiration` (Unix ms) | Google sends **empty-body** POST notifications with headers `X-Goog-Channel-ID`, `X-Goog-Resource-ID`, `X-Goog-Resource-State` (`sync`, `exists`, `not_exists`), `X-Goog-Message-Number` (`1` for `sync`, increasing thereafter), `X-Goog-Channel-Token`, and `X-Goog-Channel-Expiration` (if defined). Actual expiration is the **more restrictive** of your request or Google's internal limit/default (no auto-renew; track and re-subscribe before expiry). Stop via `POST /channels/stop` with `{ id, resourceId }`. |

**Watch channel verdict for Artha:** Skip `events.watch` before code freeze. On-demand `events.list` (bounded `timeMin`/`timeMax`) is far simpler, requires zero webhook lifecycle renewal cron jobs, and avoids holding extra channel state. Revisit `events.watch` + `syncToken` only if real-time two-way calendar sync is needed post-freeze.

### 3.4 Data Correctness, Time Zones & Idempotency Edge Cases

- **RFC 3339 & `Asia/Jakarta` (`+07:00`):**
  - Always pass an explicit IANA `timeZone` (e.g., `"Asia/Jakarta"` for WIB, `"Asia/Makassar"` for WITA, `"Asia/Jayapura"` for WIT) on both timed `start`/`end` objects and `events.list` queries. Store the user's/workspace's preferred timezone rather than hardcoding `+07:00` if expanding beyond western Indonesia.
- **All-day `date` vs timed `dateTime`:**
  - `start` and `end` must use **either** `date` (`YYYY-MM-DD`) **or** `dateTime` (RFC 3339 with offset, e.g., `2027-01-05T09:00:00+07:00`), never mixed between `start` and `end`.
  - For all-day events, Calendar follows iCalendar exclusive end date conventions (a 1-day event on `2027-01-05` uses `start.date = "2027-01-05"`, `end.date = "2027-01-06"`).
- **Recurrence (`RRULE`):**
  - Pass an array of RFC 5545 strings, e.g., `["RRULE:FREQ=MONTHLY;BYMONTHDAY=5"]`. Specify `timeZone` on `start`/`end` for recurring events so recurrence expansion stays anchored to local wall-clock time. Note that all instances and exceptions of a recurring series share the same `iCalUID`, whereas each instance has its own API `id`.
- **Reminders (`reminders.overrides`):**
  - Set `useDefault: false` when specifying custom `overrides`; each override uses `method` (`"email"` or `"popup"`) and `minutes` before start. Google Calendar allows a **maximum of 5 override reminders** per event.
- **`sendUpdates` safety:**
  - Possible values: `"all"`, `"externalOnly"`, `"none"`. Default to **`"none"`** in drafts without attendees (or require explicit approval checkbox in the HITL card when attendees are present) to prevent unintended external email invites.
- **Client-specified event `id` & idempotency:**
  - On `events.insert`, supplying a custom `id` makes retries idempotent (a duplicate insert returns conflict `409` rather than silently creating a second copy).
  - **Strict charset & length rules (RFC 2938 Section 3.1.2):** Only lowercase `a` through `v` and digits `0` through `9` (`base32hex`), length **`5` to `1024` characters**, unique per calendar. **Raw UUIDs with hyphens (`-`) or hex `w-z` are invalid** (note standard hex `0-9a-f` is technically a strict subset of `base32hex`, so stripping hyphens from a lowercase hex UUID or SHA-256 digest yields a valid `32`- or `64`-char `base32hex` ID; encode arbitrary IDs with base32hex lowercase if needed).
  - **When to use `events.import` vs `events.insert`:** Use `events.insert` (with deterministic `base32hex` `id` derived from `action_drafts.id`) for new Artha-authored events. Reserve `events.import` (with RFC 5545 `iCalUID`) for importing existing external calendar objects (e.g., migrating supplier `.ics` schedules).

### 3.5 Quotas, Billing Tiers, Retry/Backoff & Direct `fetch` Pattern

Primary source: <https://developers.google.com/workspace/calendar/api/guides/quota>

- **Rate-limit quotas:** Official defaults reported across current Workspace quota tiers are ~**10,000 requests/min/project** and ~**600 requests/min/user** (verify exact active project numbers in Cloud Console under **APIs & Services > Google Calendar API > Quotas & System Limits** `[verify in console]`).
- **2026-2027 Workspace billing tier update (verified from Google Calendar quota docs):**
  - All Google Calendar API methods and Calendar MCP requests fall under the **`Plus` billing tier bucket** (unlike Gmail's `Light`/`Medium`/`Premium` buckets).
  - **Standard Tier** (default, free): GA Google Workspace MCP servers are capped at **5,000 requests/day/project/product**.
  - **Scaled Tier** (linked Cloud Billing account): Receives a daily no-charge allowance of **1,000,000 HTTP 2xx requests/day** (`200 OK`, `204 No Content`) shared across projects on the billing account. Scaled Tier **Calendar MCP server** usage has **0 daily no-charge allowance** (billed from the first request).
  - **Key dates:** **February 1, 2027** (external AI agents must use Workspace MCP servers or `gwscli`, subject to Google's internal vs external agent classification) and **April 1, 2027** (Scaled Tier billing takes effect). Both are **after** Tech League 2026 awards (`2027-01-30`).
- **Retry & backoff (403 / 429):**
  - Google Calendar treats HTTP **`403`** (`rateLimitExceeded` / `userRateLimitExceeded`) and **`429`** (`Too Many Requests`) identically as rate-limit signals.
  - Honor `Retry-After` if present; otherwise apply **truncated exponential backoff with jitter**: `min(max_backoff, 2^n + random_ms)` (bounded retry count, e.g., max 3 retries inside `AbortSignal.timeout(15_000)` budgets).
- **Direct `fetch` in Bun/Hono:** Follow [backend/src/lib/gmail-api.ts](../../backend/src/lib/gmail-api.ts) and `google-drive-api.ts` (zero new npm packages, Zod response validation, `401` / `403 insufficientPermissions` mapped to `GoogleCalendarReconnectError`, `fields=` masks to shrink payloads).

### 3.6 HITL `action_drafts` Mapping & Prompt-Injection Defense

| Tool / Action | Permission Tier | Proposed Name / `action_type` | Security & Safety Guardrails |
| :--- | :--- | :--- | :--- |
| List calendars | Read-only | `list_google_calendars` | Bounded list; returns calendar `id`, `summary`, `timeZone`, `accessRole` wrapped in `wrapUntrustedLevel2Data('google_calendar', ...)`. |
| List / search events | Read-only | `list_google_calendar_events` | Require bounded `timeMin`/`timeMax` (e.g., max 90 days) and `maxResults <= 25`; wrap titles, descriptions, locations, and attendee display names in `wrapUntrustedLevel2Data('google_calendar', ...)` (external invites can carry hidden prompt-injection text!). |
| Check availability | Read-only | `check_google_calendar_freebusy` | Returns busy intervals only (`freebusy.query`), minimizing PII exposure. |
| Create event | **Manual HITL** (`pending_review`) | `google_calendar_event_create` | New `action_type` in `action_drafts_action_type_check`; bypass `auto`/`allow`; deterministic `base32hex` `id` derived from draft ID; default `sendUpdates='none'`; card previews calendar name, title, local time (`Asia/Jakarta`), recurrence, attendees, and reminder minutes. |
| Update / reschedule event | **Manual HITL** (`pending_review`) | `google_calendar_event_patch` | Store observed `etag`/`updated` at draft time; re-read before `patch` and fail with conflict message if modified externally. Show before/after diff on approval card. |
| Delete event | **Manual HITL** (`pending_review`) | `google_calendar_event_delete` | Strictly manual per-event confirmation; show full event summary, date, and attendee impact (`sendUpdates`). Never support bulk delete. |

---

## 4. Telegram Bot API (Primary Sources)

Primary sources: <https://core.telegram.org/bots/api>, <https://core.telegram.org/bots/features>, <https://core.telegram.org/bots/webhooks>, <https://core.telegram.org/bots/faq>.

### 4.1 Architecture Choice: Single Artha Bot vs User-Supplied Bot Token

| Criterion | Single Artha-Operated Bot *(Recommended)* | User-Supplied Bot Token per Workspace |
| :--- | :--- | :--- |
| **Token security & blast radius** | One `TELEGRAM_BOT_TOKEN` in `backend/.env` (never stored in Postgres or exposed in UI). Rotating requires one env update + `setWebhook`. | Must store arbitrary third-party bot tokens encrypted at rest (`APP_ENCRYPTION_KEY`) per workspace; leaks/compromise expose tenant bots. |
| **UMKM onboarding UX** | **1-click Deep Link** (`https://t.me/ArthaOpsBot?start=<nonce>` -> tap Start). Zero `@BotFather` friction. | Forces non-technical UMKM owners to message `@BotFather`, run `/newbot`, copy secret tokens, and paste them into Settings. |
| **Webhook scaling & routing** | **One HTTPS webhook route** (`POST /api/webhooks/telegram`) validated with one `X-Telegram-Bot-Api-Secret-Token`. | Dynamic per-tenant webhook URLs (`/webhooks/telegram/:workspaceId`) + per-tenant secret rotation + `setWebhook`/`deleteWebhook` lifecycle management per row. |
| **Branding & trust** | Consistent `@Artha...` identity matching Artha's web app and official privacy policy URL. | Tenants can customize bot name/avatar for white-label group alerts. |
| **Failure / rate-limit isolation** | All tenants share the bot's ~30 msg/sec global free broadcast limit (negligible for SMB alerts; queue/throttle outbound sends). | Per-bot rate limits isolated; a noisy tenant cannot throttle others. |

**Recommendation:** Use a **single Artha-operated bot** for both MVP and production. Revisit BYO-bot only if enterprise white-label tenants explicitly demand custom bot identities.

### 4.2 Account Linking, Deep Linking & Chat Types

- **Deep Linking limits (official):**
  - URL formats: `https://t.me/<bot_username>?start=<payload>` (private chat) and `https://t.me/<bot_username>?startgroup=<payload>` (group selection; note Telegram also documents `startgroup` flows for adding bots to groups).
  - Payload constraints: **max 64 characters**, allowed charset **`A-Z`, `a-z`, `0-9`, `_`, `-`**. Telegram recommends `base64url` encoding for binary/compact payloads.
  - Note on Bot API 10.5 (`November 22, 2026`): Telegram added `https://t.me/botinvite/<bot_username>` for bot owners to invite up to 10 users directly to private chats (informational; Artha should stick to standard `?start=<payload>`).
- **Secure nonce binding design:**
  1. Authenticated user in Artha Settings clicks **"Hubungkan Telegram"** for active `workspace_id`.
  2. Backend generates 32 random bytes (`base64url` = **43 chars**, well inside 64 chars), stores **`sha256Hex(rawNonce)`** (never plaintext nonce) in a Postgres table `telegram_link_nonces` with `user_id`, `workspace_id`, `expires_at = now() + 10 min`, `used_at = NULL`, `intent` (`private` or `group`).
  3. Return `https://t.me/<bot>?start=<rawNonce>` to UI (plus QR code optional).
  4. On inbound `/start <rawNonce>` webhook event, hash the payload with `sha256Hex`, atomically consume it (`UPDATE ... SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id, workspace_id`), and bind `chat.id` + `from.id` into `telegram_connections` (RLS enabled, `service_role`-only).
  5. **Do not reuse `oauth-state-nonce.ts`** (in-memory `Map` resets on deploy/restart and fails across multiple replicas).
- **Private vs group/supergroup chat IDs:**
  - Private chat IDs are positive integers; **group and supergroup chat IDs are negative integers** (supergroups typically `-100...`). Store `chat_id` as **`bigint`** in Postgres (and serialize as **string** in JSON/TypeScript to avoid precision surprises, noting Telegram IDs fit within 52 significant bits / signed 64-bit integer range).
  - **Supergroup upgrade (`migrate_to_chat_id`):** When a basic group upgrades to a supergroup, Telegram sends a service message with `migrate_to_chat_id` (and may also return `parameters.migrate_to_chat_id` in API errors). Listen for both and atomically update `telegram_connections.chat_id`.
  - **Bot membership changes (`my_chat_member`):** Explicitly include `"my_chat_member"` in `allowed_updates` to detect `status: "kicked"` or `"left"` (user blocked bot or removed it from group) and mark the connection `needs_reconnect` immediately.
  - **Group Privacy Mode:** Enabled by default (`can_read_all_group_messages: false`), so the bot only receives `/command@bot_username`, general commands when it was the last bot to speak, mentions, and direct replies to its own messages. **Keep Privacy Mode ON** for Artha (strong data minimization; avoids reading unrelated staff chatter). Privacy mode is configured via `@BotFather` (and Bot API 10.5 `November 22, 2026` also added `setMySettings` to toggle privacy mode programmatically).

### 4.3 Inbound Delivery: `setWebhook` vs `getUpdates`

| Aspect | `setWebhook` *(Recommended for Prod & Staging)* | `getUpdates` Long Polling |
| :--- | :--- | :--- |
| **Mutual exclusivity** | Calling `getUpdates` while a webhook is active fails with **HTTP `409 Conflict`** (must call `deleteWebhook` first). | Setting a webhook automatically stops polling. |
| **Allowed HTTPS ports** | Strictly **`443`**, **`80`**, **`88`**, or **`8443`** (HTTPS with valid or uploaded cert required). | Outbound HTTPS only (no public inbound URL needed). |
| **Webhook verification** | Pass `secret_token` (**1-256 chars**, charset `A-Z`, `a-z`, `0-9`, `_`, `-`). Verify incoming **`X-Telegram-Bot-Api-Secret-Token`** header using **`safeTokenEqual()`** ([backend/src/lib/crypto.ts](../../backend/src/lib/crypto.ts#L116-L120)). Return `401` immediately on mismatch before parsing heavy JSON. | Authenticated by outbound `bot<token>` TLS call. |
| **Source IP ranges** | IPv4 only (**IPv6 is not supported**): **`149.154.160.0/20`** and **`91.108.4.0/22`**. Note: if fronted by Cloudflare/reverse proxy, check proxy headers carefully rather than blindly trusting raw `X-Forwarded-For`; treat `secret_token` as primary auth and IP ranges as optional firewall defense-in-depth. | N/A |
| **Key `setWebhook` params** | `allowed_updates` (e.g., `["message", "callback_query", "my_chat_member"]`), `drop_pending_updates: true` on cutover, `max_connections` (`1` to `100,000`, default **`40`**; lower to `10-20` to protect small API instances). | `timeout`, `offset`, `allowed_updates`. |
| **Fit with Artha topology** | **Strong fit:** Hono API handles `POST /api/webhooks/telegram`, checks `secret_token`, inserts/dedupes `update_id` in Postgres, enqueues async work into `job_queue` (processed by `worker.ts`), and returns `200 OK` fast (< 1-2 s) so Telegram does not retry/stall. | Useful **only** for local developer laptops without a tunnel (if using a **separate dev bot token**, never sharing the prod bot token!). |

### 4.4 Outbound Delivery & Interactive HITL Trade-offs

- **`sendMessage` constraints:**
  - **Text cap:** **4,096 characters** after entity parsing (split long summaries cleanly across chunks or link to the full view in Artha).
  - **`parse_mode`: `HTML` vs `MarkdownV2`:**
    - **`HTML` (recommended for programmatic templates):** Only 3 characters require escaping in text (`<` -> `&lt;`, `>` -> `&gt;`, `&` -> `&amp;`, plus `"` -> `&quot;` in attributes). Far less brittle when rendering Indonesian currency (`Rp 1.250.000`), SKUs, hyphens, periods, and product names.
    - **`MarkdownV2`:** Requires escaping **18 reserved characters** in normal text (`_`, `*`, `[`, `]`, `(`, `)`, `~`, `` ` ``, `>`, `#`, `+`, `-`, `=`, `|`, `{`, `}`, `.`, `!`), plus `\` and `` ` `` in `code`/`pre`, and `)` and `\` in link URLs. One missed `.` in `Rp 10.000` or `-` in an invoice ID fails the entire API call with `400 Bad Request`.
  - **`link_preview_options`:** Set `{ is_disabled: true }` on alert cards linking to Artha so Telegram does not scrape private/auth-gated URLs or clutter messages with preview boxes.
- **Updating messages & inline buttons:**
  - **`editMessageText`:** Update the sent notification in place (e.g., `"Status: Disetujui di Artha"` or removing buttons after an action completes) to prevent duplicate taps.
  - **`InlineKeyboardButton`:** Each button must carry **exactly one** action field (`url`, `callback_data`, `login_url`, `web_app`, etc.).
  - **`callback_data` cap:** **1 to 64 bytes (UTF-8)**. Store compact opaque references (e.g., `ack:<shortId>` or action token), never serialized payloads or full UUIDs plus verbs that exceed 64 bytes (`"approve:" + 36-char UUID = 44 bytes` fits, adding prefixes/workspace IDs quickly overflows 64 bytes).
  - **`answerCallbackQuery`:** Always call promptly after receiving a `callback_query` to clear Telegram's button loading spinner and show a brief toast/alert.
- **Security & UX trade-off for HITL approvals in Telegram:**

| Approach | Security | UX Speed | Recommended Use |
| :--- | :--- | :--- | :--- |
| **`url` button -> Artha `/approvals?id=...`** *(Recommended default)* | **High:** Full Supabase session auth, explicit `user_id` ownership check, full diff table / WYSIWYG preview, CSRF/origin guarantees, complete audit trail. Safe even when alerts go to a **team group chat**. | Medium (1 extra tap opens browser/PWA). | **All financial & external write drafts** (`record_sale`, `record_purchase`, `stock_adjustment`, `invoice_draft`, `purchase_order_draft`, `followup_message`, Google Workspace / Calendar mutations). |
| **Inline `callback_query` directly in Telegram** | **Medium (private) / Low (group):** Any member of a group chat can tap a button unless backend strictly verifies `callback_query.from.id` matches an authorized linked owner. Does **not** show full multi-row Sheet diffs or rich email HTML clearly inside 4,096 chars. Susceptible to accidental taps on mobile. | Fast (1 tap inside Telegram). | Optional **low-risk actions only** in **private verified 1:1 chats** (e.g., `"Tandai sudah dibaca"`, `"Tunda pengingat 1 jam"`, `"Terima ringkasan harian"`), with atomic server-side status check and `from.id` validation. |

### 4.5 Rate Limits, Error Handling & Idempotency

Primary source: <https://core.telegram.org/bots/faq> and <https://core.telegram.org/bots/api#responseparameters>

- **Official rate limits:**
  - Single chat: avoid exceeding **~1 message per second** (short bursts may pass, sustained bursts trigger `429`).
  - Group chat: max **20 messages per minute** per group.
  - Global bulk broadcast (free): max **~30 messages per second** across all chats.
  - Paid broadcasts (via `@BotFather` + Telegram Stars): up to 1,000 messages/sec when eligible (not needed for Artha SMB notifications).
- **Error response handling (`ok: false`, `error_code`, `description`, `parameters`):**
  - **HTTP `429 Too Many Requests`:** Read `parameters.retry_after` (integer seconds), reschedule the Postgres `job_queue` notification row (`run_at = now() + retry_after`) instead of blocking the HTTP request or tight-loop retrying.
  - **HTTP `403 Forbidden`:** User blocked the bot or bot was kicked from the group (`"bot was blocked by the user"`, `"bot was kicked from the group chat"`). Mark `telegram_connections.needs_reconnect = true` + `last_error`, stop retrying, and notify in-app.
  - **`parameters.migrate_to_chat_id`:** Atomically update `chat_id` to the new supergroup ID and retry once.
- **Idempotency:**
  - Inbound webhook: persist processed `update_id` values (unique PK with TTL cleanup, e.g., 7 days) so Telegram retries after transient `5xx`/timeouts never duplicate side effects or consume nonces twice.
  - Outbound notifications: store `telegram_message_id` + `idempotency_key` (e.g., `notification.id`) and mark status before/after send. Note Telegram `sendMessage` has **no native idempotency key header**, so at-least-once retries after a network drop can occasionally duplicate an alert; record attempts cleanly and keep retry windows conservative.

### 4.6 Security, Privacy & Telegram Platform Terms

- **Webhook spoofing:** Mandatory `secret_token` check via `safeTokenEqual()`; reject missing/invalid header with `401` before DB writes. Never put `TELEGRAM_BOT_TOKEN` in URLs logged by proxies/error trackers (redact request URLs in logs).
- **Deep-link CSRF & replay:** One-time SHA-256 hashed nonce, 10-minute TTL, atomic `used_at` check, bound to `(user_id, workspace_id)`. Require the user to be authenticated inside Artha to generate the link; consider warning/confirming if a chat ID is already linked to another Artha account.
- **Inbound prompt injection:** If Artha ever accepts free-text messages from Telegram into the AI agent (post-freeze), treat every message body, username, forwarded text, and caption as untrusted external data wrapped in `wrapUntrustedLevel2Data('telegram', ...)`, strictly disallow auto-approved writes, and require `from.id` allowlisting.
- **Data minimization:** Do **not** archive full Telegram chat histories in Postgres unless a user explicitly opts into a chat bridge feature. Store only link metadata (`chat_id`, `chat_type`, `telegram_user_id`, optional redacted display label, `needs_reconnect`, `last_error`) and minimal outbound delivery metadata (`notification_id`, `telegram_message_id`, `sent_at`).
- **Bot Terms & Privacy Policy (official):**
  - **Bot Developer Terms of Service:** <https://telegram.org/tos/bot-developers>
  - **Terms of Service for Bots:** <https://telegram.org/tos/bots>
  - **Standard Bot Privacy Policy:** <https://telegram.org/privacy-tpa> (applies by default if no custom URL is registered in `@BotFather`).
  - **Compliance requirement:** Under Section 4 of the Bot Developer Terms, because Artha links Telegram chat IDs to workspace accounts and processes operational notifications/data beyond the default template, Artha must publish and register a **custom Privacy Policy URL via `@BotFather`** explaining collected fields (`user_id`, `chat_id`, opt-in notification prefs), retention, deletion on disconnect, and AI-provider handling (aligning with [docs/competition.md](../competition.md) Section 7).

---

## 5. Splitting Drive, Sheets & Docs (and Webhook vs Telegram) in the Integrations Catalog

### 5.1 Google Drive, Sheets & Docs: Option A vs Option B

| Criterion | Option A: 3 UI Cards, 1 Shared `google_workspace_connections` Grant *(Recommended)* | Option B: 3 Separate OAuth Connections / DB Rows |
| :--- | :--- | :--- |
| **OAuth scopes & Google behavior** | Single `openid email drive.file` grant. Under Google's API rules, `drive.file` already authorizes **Drive API v3 + Sheets API v4 + Docs API v1** on picked/created files. Zero extra scopes or consent screens. | Forces the user through **3 identical Google OAuth consent screens** requesting the exact same `drive.file` scope (confusing UX; looks redundant on the consent screen). |
| **Token & revocation reality** | **Honest model:** Matches Google's actual token grant. One connect/reconnect/disconnect controls all three cards simultaneously (clearly explained in the Sheet: *"Berbagi 1 koneksi Google Drive (`drive.file`) dengan Sheets & Docs"*). | **Broken isolation:** Because Google `/revoke` invalidates **all scopes granted to the project for that user**, disconnecting "Sheets" would secretly revoke "Drive" and "Docs" (and even Gmail!) unless provisioned as 3 separate Google Cloud projects. |
| **Token cap (100 live refresh tokens)** | Uses **1** refresh token slot per user (well within Google's 100-token cap per client ID). | Consumes 3x slots per user for zero permission benefit. |
| **Discoverability & UX** | Users searching `"sheets"`, `"spreadsheet"`, `"docs"`, `"dokumen"`, or `"drive"` immediately find the exact product card with its own official icon, targeted example prompts, and per-product tool summary! | Same discoverability, but worse connect friction and contradictory status badges when tokens revoke together. |
| **DB / backend migration cost** | **Zero backend schema changes.** Reuses `google_workspace_connections`, `google_drive_files`, `useIntegrationsStatus()`, and existing routes. | Requires new tables/rows, per-product migration, and 3x OAuth state/callback flows. |
| **Disconnect UX clarity** | Clear shared-connection copy inside `ConfirmActionDialog`: disconnecting removes live access for Drive, Sheets, and Docs while keeping local snapshots in `/files` intact. | Misleadingly implies disconnecting Sheets leaves Drive/Docs connected. |

**Verdict:** Adopt **Option A**. It gives UMKM users crisp per-product clarity (Google Drive, Google Sheets, Google Docs) while remaining completely honest about Google's shared `drive.file` grant and avoiding revocation bugs.

### 5.2 Splitting `Webhook & Telegram` into Distinct Entries

Do **not** keep `webhook-telegram` merged:
- **`telegram` (`Telegram`):** Provider `Telegram`, category `Notifikasi` / `Otomasi`, uses single Artha-operated bot + deep-link nonce (`https://t.me/<bot>?start=...`) + `telegram_connections` + optional inbound `setWebhook`. Needs `telegram.svg` icon.
- **`webhook` (`Webhook`):** Provider `Kustom` (or `Artha`), category `Otomasi`, user-supplied HTTPS destination URL, outbound event triggers (e.g., after approval execution), HMAC-SHA256 request signing secret, strict SSRF protection (block private/loopback/link-local/metadata IPs, DNS rebinding checks, HTTPS-only, timeouts), and retry/dead-letter visibility. Uses `lucide-react` `WebhookIcon` (no third-party brand logo needed).

### 5.3 Concrete Codebase Impact Checklist

When implementing the catalog split (note: **not** edited in this research task):

1. **`frontend/src/features/settings/components/integrations/integrations-catalog.ts`:**
   - Replace `'google-workspace'` with `'google-drive'`, `'google-sheets'`, `'google-docs'` (Option A).
   - Replace `'webhook-telegram'` with `'telegram'` and `'webhook'`.
   - Keep `google-calendar` as `'coming_soon'` until implemented.
   - **Backward compatibility:** Extend `integrationConnectorParser` (or map legacy query params inside `IntegrationsSection` / `useEffect` `replace`) so existing bookmarks/links using `?connector=google-workspace` map smoothly to `'google-drive'` and `?connector=webhook-telegram` map to `'telegram'`.
2. **`frontend/src/features/settings/components/integrations/integration-icon.tsx`:**
   - Map `'google-drive'`, `'google-sheets'`, `'google-docs'` directly to existing `google-drive.svg`, `google-sheets.svg`, `google-docs.svg`.
   - Map `'telegram'` to new `frontend/src/assets/integrations/telegram.svg`.
   - Map `'webhook'` to `WebhookIcon` from `lucide-react` (distinct from `BellRingIcon`).
3. **`frontend/src/features/settings/components/integrations/integration-detail-sheet.tsx`:**
   - Render a shared-grant notice banner/chip row (reusing `GoogleWorkspaceProductIcons`) for `'google-drive'`, `'google-sheets'`, `'google-docs'` stating that connect/reconnect/disconnect applies to all 3 Google file connectors together.
   - Update `ConfirmActionDialog` condition from `item?.id === 'google-workspace'` to a helper `isSharedGoogleWorkspaceConnector(item.id)` so all 3 show the shared-disconnect warning (preserving `/files` snapshots).
   - Avoid misleading `"Kredensial OAuth Google belum diisi"` copy on non-Google `coming_soon` items (`telegram`, `webhook`).
4. **`frontend/src/features/settings/components/integrations/integrations-section.tsx` & `useIntegrationsStatus.ts`:**
   - Resolve status for `'google-drive'`, `'google-sheets'`, and `'google-docs'` from the same `status.workspaceStatus` object, and set `busyId` appropriately (e.g., `'google-workspace'` disables action buttons across all 3 cards while connecting/disconnecting to avoid double requests).
   - Keep `gmail` independent.
5. **`docs/competition.md`:**
   - Add Telegram logo source, PD-geometric / trademark disclaimer, and (when Telegram ships) update the AI/integration notes plus `@BotFather` privacy policy link reference.

---

## 6. Official SVG Icon Sourcing & Brand Guidelines

### 6.1 Audit of Existing SVGs in `frontend/src/assets/integrations/`

| File | Size | XML Comments / Structure | Issues / Notes |
| :--- | :--- | :--- | :--- |
| `gmail.svg` | 419 B | Clean `<svg viewBox="52 42 88 66">`, 5 inline-filled `<path>` elements, no comments, no `<style>`. | Clean. Exact 2020q4 multi-color artwork. |
| `google-drive.svg` | 755 B | Clean `<svg viewBox="0 0 87.3 78">`, 6 inline-filled `<path>` elements, no comments, no `<style>`. | Clean. Exact 2020q4 multi-color artwork. |
| `google-sheets.svg` | 460 B | Clean `<svg viewBox="0 0 64 88">`, 3 inline-filled `<path>` elements, no comments, no `<style>`. | Clean. Multi-color (`#188038`, `#34a853`, `#fff`). |
| `google-docs.svg` | 700 B | Contains `<?xml ...?>` and **Adobe Illustrator XML comment** (`<!-- Generator: Adobe Illustrator 25.0.0 ... -->`), plus internal `<style>` classes (`.st0`, `.st1`, `.st2`). | Consider stripping the Illustrator comment (consistent with repo comment hygiene) and inlining `fill` attributes so `<style>` classes never collide if SVGs are ever inlined rather than loaded via `<img>`. |
| `google-calendar.svg` | 2.3 KB | Contains `<?xml ...?>` and **Adobe Illustrator XML comment** (`<!-- Generator: Adobe Illustrator 23.0.1 ... -->`), legacy `xlink`/`enable-background` attributes, and `transform="translate(3.75 3.75)"` with `-3.75` coordinates inside `viewBox="0 0 200 200"`. | Valid when loaded via `<img>`, and colors/shapes match Google's multi-color "31" icon. Optional cleanup: remove Illustrator comment and unused XML attributes (do **not** alter shapes or colors). |
| `telegram.svg` | **Missing** | N/A | Required when splitting `webhook-telegram` into `telegram` + `webhook`. |

### 6.2 Google Workspace Brand Rules (Cross-Reference)

See [integrations-ui-and-consistency.md](integrations-ui-and-consistency.md#11-google-official-brand--product-icon-guidelines) for the full allowed/forbidden table. Key reminders for Calendar, Drive, Sheets, Docs, and Gmail:
- Only `developers.google.com/workspace/drive/api/guides/branding` explicitly waives pre-approval for the Drive logo in-app. Gmail, Sheets, Docs, and Calendar fall under Google Brand Resource Center / Partner Marketing Hub trademark guidelines (<https://about.google/brand-resource-center/brand-elements/>, <https://about.google/brand-resource-center/products-and-services/>).
- Never recolor, crop, distort, rotate, or combine Google product icons with Artha's mark. Keep Artha's logo more prominent when displayed together. Use factual compatibility wording (e.g., `"Terhubung ke Google Calendar"`, `"Pilih dari Google Drive"`).
- Check whether any post-2025 Workspace icon refreshes supersede the 2020q4 assets before public commercial launch `[verify in Google Brand Resource Center]`.

### 6.3 Telegram Brand Guidelines & Recommended Clean SVG Source

- **Official Telegram press/logos page:** <https://telegram.org/press>
  - Telegram permits downloading official logos for illustrations, buttons, or graphics, **provided you make it clear that you do not officially represent Telegram** (no implied endorsement or official partnership).
- **Recommended local SVG source:**
  - Wikimedia Commons **`File:Telegram_2019_Logo.svg`** (<https://commons.wikimedia.org/wiki/File:Telegram_2019_Logo.svg>) or **`File:Telegram_logo.svg`** (<https://commons.wikimedia.org/wiki/File:Telegram_logo.svg>), stored locally as `frontend/src/assets/integrations/telegram.svg` (no external CDN hotlink, zero new npm deps).
- **Licensing & attribution nuance (for [docs/competition.md](../competition.md)):**
  - Both Wikimedia Commons files carry a dual legal classification: **Public Domain (below threshold of originality for simple geometric shapes)** for copyright purposes, **AND Trademark protected by Telegram** (must not confuse users or imply official affiliation).
  - Record upstream source URL, `"Trademark milik Telegram Messenger Inc. (penggunaan nominatif tidak dimodifikasi, bukan representasi resmi Telegram)"` in `docs/competition.md` Section 6C. Keep unmodified inside the neutral rounded card tile (`bg-card`, `border-border`) matching existing Google icons.

---

## 7. Recommended Phased Architecture & Open Decisions

### Phase 1: Pre-Freeze (`2026-12-30` to `2027-01-06 23:59 WIB`)

- **Do first (zero backend risk, high UX clarity):**
  - Execute **Option A** catalog split (`google-drive`, `google-sheets`, `google-docs` sharing 1 `google_workspace_connections` grant, plus `?connector=google-workspace` backward-compat alias).
  - Split `webhook-telegram` into `telegram` (with unmodified local `telegram.svg` + `docs/competition.md` attribution) and `webhook` (`WebhookIcon`), both clearly labeled `Segera hadir` until backend ships.
  - Strip Illustrator XML comments from `google-calendar.svg` and `google-docs.svg` (optional cleanup; keep artwork identical).
  - **Fix OAuth revocation guard** in `gmail.service.ts` and `google-workspace.service.ts`: skip calling `oauth2.googleapis.com/revoke` if the user still has another active Google connector on the same `GOOGLE_CLIENT_ID`, or document the cross-connector revocation clearly in the confirmation dialog.
- **Only if existing Google Workspace + Gmail live QA is already green before `2027-01-03`:**
  - Minimal **Telegram outbound-only notifications** (single Artha bot, deep-link nonce in Postgres, `setWebhook` + `safeTokenEqual`, `HTML` mode, `url` button back to `/approvals`, `429 retry_after` + `403 needs_reconnect`, `@BotFather` privacy policy URL).
  - Defer **Google Calendar** write/read implementation to post-freeze unless a live judges' scenario specifically requires scheduling reminders before `2027-01-06`.

### Phase 2: Post-Freeze / Post-Competition (`2027-01-20+`)

- **Google Calendar integration (`backend/src/modules/google-calendar/`):** Separate OAuth connection (`calendar.events.owned` + `calendar.calendarlist.readonly`, or `calendar.app.created`), `calendarList.list`, bounded `events.list`, `freebusy.query`, manual HITL `google_calendar_event_create` (`base32hex` ID, `sendUpdates='none'`), `patch` (with `etag` staleness), and `delete`. Evaluate `events.watch` + `syncToken` only if real-time two-way sync is requested.
- **Telegram interactive extensions:** Low-risk private-chat `callback_query` actions (mark read, snooze), optional inbound AI chat with strict `wrapUntrustedLevel2Data('telegram', ...)` + `from.id` allowlist.
- **Generic outbound `webhook` module:** HTTPS-only endpoint, HMAC-SHA256 signatures, SSRF IP/DNS protections, delivery logs.
- **Google Workspace MCP & Scaled Tier review:** Re-evaluate Google's **February 1, 2027** (MCP requirement for external AI agents) and **April 1, 2027** (Scaled Tier billing, Calendar `Plus` bucket) rules before any public post-competition launch.
- **Separate Google Cloud projects (optional):** Isolate Gmail, Drive/Picker, and Calendar revocations completely at the OAuth project level.

### Open Decisions

1. **Google Calendar scope tier:** Choose `calendar.app.created` (strictest isolation, dedicated `"Pengingat Artha"` calendar, cannot read user's existing events) vs `calendar.events.owned` + `calendar.calendarlist.readonly` (reads/writes owner's existing calendars). Verify exact Cloud Console tier badge for `calendar.app.created` `[verify in console]`.
2. **Revocation behavior on shared `GOOGLE_CLIENT_ID`:** Confirm whether disconnecting Gmail or Google Workspace should skip `/revoke` while the other connector remains active, or revoke both and warn the user.
3. **Telegram notification scope before freeze:** Decide whether to leave `telegram` as `Segera hadir` through `2027-01-06` (safer) or ship a minimal outbound-only alert MVP if QA leaves buffer days.
4. **Telegram `@BotFather` custom Privacy Policy URL:** Confirm the public URL (`https://tryartha.biz.id/...`) before enabling a public Telegram bot.
5. **Post-competition Google Calendar/Gmail/Drive MCP classification:** Verify whether Artha qualifies as an internal vs external AI agent under Google's Feb 1, 2027 enforcement guidance.

---

## 8. Primary Source References

### Google Calendar API v3 & OAuth 2.0
- Calendar API OAuth 2.0 Scopes: <https://developers.google.com/workspace/calendar/api/auth>
- Calendar API Usage Limits, Quotas & Billing Tiers (`Plus`, Feb 1 / Apr 1, 2027): <https://developers.google.com/workspace/calendar/api/guides/quota>
- Calendar API Push Notifications (`events.watch`, headers, `channels.stop`): <https://developers.google.com/workspace/calendar/api/guides/push>
- Calendar API `calendarList.list` Reference: <https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list>
- Calendar API `events` Resource (`id` `base32hex`, `iCalUID`, `recurrence`, `reminders`): <https://developers.google.com/workspace/calendar/api/v3/reference/events>
- Calendar API `events.list` Reference (`singleEvents`, `orderBy`, `syncToken`, `410 GONE`): <https://developers.google.com/workspace/calendar/api/v3/reference/events/list>
- Calendar API `events.insert` Reference: <https://developers.google.com/workspace/calendar/api/v3/reference/events/insert>
- Calendar API `events.import` Reference (`iCalUID`): <https://developers.google.com/workspace/calendar/api/v3/reference/events/import>
- Calendar API `freebusy.query` Reference (`groupExpansionMax`, `calendarExpansionMax`): <https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query>
- Google OAuth 2.0 Web Server Flow (including `oauth2.googleapis.com/revoke` project-wide behavior): <https://developers.google.com/identity/protocols/oauth2/web-server>
- Google OAuth 2.0 Policies: <https://developers.google.com/identity/protocols/oauth2/policies>

### Telegram Bot API, Webhooks & Policies
- Telegram Bot API Reference (`setWebhook`, `sendMessage`, `editMessageText`, `InlineKeyboardButton`, `callback_data`, `answerCallbackQuery`, `ResponseParameters`, `HTML`/`MarkdownV2`, `my_chat_member`, Bot API 10.5 `setMySettings`): <https://core.telegram.org/bots/api>
- Telegram Bot Features (Deep Linking 64-char limit, Privacy Mode, Inline Keyboards): <https://core.telegram.org/bots/features>
- Telegram Webhooks Guide (Ports `443`/`80`/`88`/`8443`, IPv4 subnets `149.154.160.0/20` & `91.108.4.0/22`): <https://core.telegram.org/bots/webhooks>
- Telegram Bots FAQ (Rate limits: 1 msg/s chat, 20 msg/min group, 30 msg/s broadcast, paid broadcasts): <https://core.telegram.org/bots/faq>
- Telegram Bot Platform Developer Terms of Service: <https://telegram.org/tos/bot-developers>
- Telegram Terms of Service for Bots: <https://telegram.org/tos/bots>
- Telegram Standard Bot Privacy Policy: <https://telegram.org/privacy-tpa>

### Brand Guidelines & SVG Icon Sources
- Google Brand Resource Center (Brand Elements / Product Icons): <https://about.google/brand-resource-center/brand-elements/>
- Google Brand Resource Center (Products & Services): <https://about.google/brand-resource-center/products-and-services/>
- Google Drive API Branding Guidelines: <https://developers.google.com/workspace/drive/api/guides/branding>
- Telegram Logos & Press Assets: <https://telegram.org/press>
- Wikimedia Commons `File:Telegram_2019_Logo.svg`: <https://commons.wikimedia.org/wiki/File:Telegram_2019_Logo.svg>
- Wikimedia Commons `File:Telegram_logo.svg`: <https://commons.wikimedia.org/wiki/File:Telegram_logo.svg>

### Internal Repository References
- [docs/research/google-workspace-integrations.md](google-workspace-integrations.md)
- [docs/research/integrations-ui-and-consistency.md](integrations-ui-and-consistency.md)
- [docs/competition.md](../competition.md)
- [backend/src/lib/google-oauth.ts](../../backend/src/lib/google-oauth.ts)
- [backend/src/lib/crypto.ts](../../backend/src/lib/crypto.ts)
- [backend/src/lib/oauth-state-nonce.ts](../../backend/src/lib/oauth-state-nonce.ts)
- [backend/src/config/env.ts](../../backend/src/config/env.ts)
- [backend/src/jobs/worker.ts](../../backend/src/jobs/worker.ts)
- [backend/src/db/migrations/2026-12-29_084733_create_google_workspace_tables.sql](../../backend/src/db/migrations/2026-12-29_084733_create_google_workspace_tables.sql)
- [backend/src/db/migrations/2026-12-22_230521_switch_notifications_channel_to_email.sql](../../backend/src/db/migrations/2026-12-22_230521_switch_notifications_channel_to_email.sql)
- [backend/src/db/migrations/2026-12-23_161417_add_notification_preferences_to_profiles.sql](../../backend/src/db/migrations/2026-12-23_161417_add_notification_preferences_to_profiles.sql)
- [frontend/src/features/settings/components/integrations/integrations-catalog.ts](../../frontend/src/features/settings/components/integrations/integrations-catalog.ts)
- [frontend/src/features/settings/components/integrations/integration-icon.tsx](../../frontend/src/features/settings/components/integrations/integration-icon.tsx)
- [frontend/src/features/settings/components/integrations/integration-detail-sheet.tsx](../../frontend/src/features/settings/components/integrations/integration-detail-sheet.tsx)
- [frontend/src/features/settings/components/integrations/integrations-section.tsx](../../frontend/src/features/settings/components/integrations/integrations-section.tsx)
- [frontend/src/features/settings/hooks/useIntegrationsStatus.ts](../../frontend/src/features/settings/hooks/useIntegrationsStatus.ts)
