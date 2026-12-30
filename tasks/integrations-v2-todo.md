# Tasks: Integrations v2 (Google Workspace Drill-Down, Google Calendar & Telegram)

Plan: [integrations-v2-plan.md](integrations-v2-plan.md)

## Task 1: Google OAuth Calendar helpers & shared revoke guard
**Description:** Extend `backend/src/lib/google-oauth.ts` with isolated Calendar OAuth helpers (`calendar.events.owned`, `calendar.calendarlist.readonly`, `include_granted_scopes: false`, `/settings/integrations/google-calendar` callback, `GoogleCalendarReconnectError`, `refreshCalendarAccessToken`) and add `backend/src/lib/google-revoke-guard.ts` so `gmail.service.ts` and `google-workspace.service.ts` only call Google `/revoke` when no other Google connector remains active for that user.
**Acceptance criteria:**
- [x] Calendar OAuth URL sets `include_granted_scopes=false` and isolated scopes.
- [x] `disconnectGmail` and `disconnectGoogleWorkspace` skip Google `/revoke` when another Google connector is active for the same user, and still call `/revoke` when it is the last active connector.
**Verification:**
- [x] `cd backend && bun test tests/lib/google-oauth-calendar.test.ts`
**Dependencies:** None
**Files likely touched:** `backend/src/lib/google-oauth.ts`, `backend/src/lib/google-revoke-guard.ts`, `backend/src/modules/gmail/gmail.service.ts`, `backend/src/modules/google-workspace/google-workspace.service.ts`, `backend/tests/lib/google-oauth-calendar.test.ts`
**Estimated scope:** M

## Task 2: SQL migration for Calendar, Telegram, and Calendar action types
**Description:** Add a timestamped `-- @up` / `-- @down` migration creating `google_calendar_connections`, `telegram_connections`, and `telegram_link_nonces` (RLS enabled, revoked from `public, anon, authenticated`, granted to `service_role`), and extending `action_drafts_action_type_check` with `google_calendar_event_create` and `google_calendar_event_update`.
**Acceptance criteria:**
- [x] All 3 new tables have RLS enabled, `service_role` grants in `-- @up`, and matching `revoke` + `drop` in `-- @down`.
- [x] `action_drafts_action_type_check` includes both Calendar action types; policy tables remain unchanged (manual-only).
**Verification:**
- [x] Inspect migration markers, grants, and check constraints manually; verify migration CLI parser test passes.
**Dependencies:** None
**Files likely touched:** `backend/src/db/migrations/2026-12-31_001500_create_google_calendar_and_telegram_tables.sql`
**Estimated scope:** S

## Task 3: Backend env config & Google Calendar REST client
**Description:** Add optional Telegram env variables (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `isTelegramConfigured()`) to `backend/src/config/env.ts`, and implement `backend/src/lib/google-calendar-api.ts` using direct `fetch`, Zod validation, `Asia/Jakarta` defaults, and deterministic lowercase `base32hex` event IDs.
**Acceptance criteria:**
- [x] `listCalendars`, `listCalendarEvents`, `createCalendarEvent`, and `updateCalendarEvent` validate inputs/responses and map `401`/`403` insufficient scopes to `GoogleCalendarReconnectError`.
- [x] `buildDeterministicCalendarEventId` outputs valid lowercase `base32hex` (`a-v`, `0-9`, 5..1024 chars).
**Verification:**
- [x] `cd backend && bun test tests/lib/google-calendar-api.test.ts`
**Dependencies:** Task 1
**Files likely touched:** `backend/src/config/env.ts`, `backend/src/lib/google-calendar-api.ts`, `backend/tests/lib/google-calendar-api.test.ts`
**Estimated scope:** M

## Checkpoint: Foundation
- [x] Tasks 1-3 tests pass

## Task 4: Backend `google-calendar` module & routes
**Description:** Implement `backend/src/modules/google-calendar/` (`dto`, `repository`, `request`, `resource`, `service`, `controller`, `route`), register `/google-calendar` in `backend/src/routes/index.ts`, and wire revoke guard across Gmail, Workspace, and Calendar connections.
**Acceptance criteria:**
- [x] `resource.ts` strips `refresh_token_encrypted`; all mutation routes use `requireAuthStrict` and rate limiting.
- [x] Uses PostgreSQL-backed nonce/encrypted state validation matching `google-workspace.service.ts`.
**Verification:**
- [x] `cd backend && bun test tests/modules/google-calendar/google-calendar.test.ts`
**Dependencies:** Tasks 1, 2, 3
**Files likely touched:** `backend/src/modules/google-calendar/*`, `backend/src/routes/index.ts`, `backend/tests/modules/google-calendar/google-calendar.test.ts`
**Estimated scope:** M

## Task 5: Manual-only Calendar approvals, executor, and chat tools
**Description:** Add `google_calendar_event_create` and `google_calendar_event_update` to `approvals` (`dto`, `request`, `resource`, `transactions` manual-only guard), implement `execute-google-calendar.ts` (invoked outside DB transaction in `execute-approval.ts`), implement `google-calendar-tools.ts` (`wrapUntrustedLevel2Data`) and `google-calendar-draft-tools.ts` (manual-only), wire into `run-orchestrator.helpers.ts`, `draft-tool.ts`, and `chat.service.ts`.
**Acceptance criteria:**
- [x] Calendar action types cannot persist `session`/`always` policies and cannot be created via generic `create_action_draft`.
- [x] `execute-google-calendar.ts` runs outside DB transaction with `sendUpdates: 'none'`, deterministic event ID, and treats `409` duplicate create as idempotent success.
- [x] Read tools wrap output with `wrapUntrustedLevel2Data('google_calendar', ...)`.
**Verification:**
- [x] `cd backend && bun test tests/modules/chat/google-calendar-tools.test.ts tests/jobs/execute-google-calendar.test.ts`
**Dependencies:** Tasks 3, 4
**Files likely touched:** `backend/src/modules/approvals/*`, `backend/src/jobs/handlers/execute-google-calendar.ts`, `backend/src/jobs/handlers/execute-approval.ts`, `backend/src/modules/chat/tools/google-calendar-*.ts`, `backend/src/modules/chat/tools/draft-tool.ts`, `backend/src/modules/chat/agent/run-orchestrator.helpers.ts`, `backend/src/modules/chat/chat.service.ts`
**Estimated scope:** L (keep each file < 350 lines)

## Checkpoint: Google Calendar Backend
- [x] Backend tests, typecheck, and build pass

## Task 6: Telegram Bot API client, module, webhook & approval notifier
**Description:** Implement `backend/src/lib/telegram-api.ts` (HTML escaping, `sendTelegramMessage` with `url` button, `link_preview_options`, `403` blocked error, `429 retry_after`), `backend/src/modules/telegram/` (`GET /`, `POST /link-url`, `PATCH /settings`, `DELETE /`, `POST /webhook` guarded by `safeTokenEqual` on `X-Telegram-Bot-Api-Secret-Token`, atomic SHA-256 nonce consumption, `migrate_to_chat_id`, `my_chat_member`), register `/telegram` in `backend/src/routes/index.ts`, and wire best-effort `telegram-approval-notifier.ts` into `approvals.repository.ts`.
**Acceptance criteria:**
- [x] Invalid/missing webhook secret returns `401`; unconfigured secret fails closed (`503`).
- [x] Deep-link nonce is hashed with SHA-256, TTL 10 min, single-use (`consumed_at is null`).
- [x] `403` blocked/kicked marks `needs_reconnect = true`; outbound HTML escapes `<`, `>`, `&`.
**Verification:**
- [x] `cd backend && bun test tests/lib/telegram-api.test.ts tests/modules/telegram/telegram.test.ts`
**Dependencies:** Tasks 2, 3
**Files likely touched:** `backend/src/lib/telegram-api.ts`, `backend/src/modules/telegram/*`, `backend/src/jobs/handlers/telegram-approval-notifier.ts`, `backend/src/modules/approvals/approvals.repository.ts`, `backend/src/routes/index.ts`
**Estimated scope:** L (modular files < 350 lines each)

## Checkpoint: Telegram Backend
- [x] All backend tests, typecheck, and build pass

## Task 7: Clean integration SVG assets & update `docs/competition.md`
**Description:** Add clean official `frontend/src/assets/integrations/telegram.svg` (canonical paper-plane mark), strip Illustrator comments/XML prolog/`<style>` from `google-calendar.svg` and `google-docs.svg` into clean inline SVG attributes while preserving exact brand shapes and colors, and record Telegram attribution in `docs/competition.md`.
**Acceptance criteria:**
- [x] Zero comments in SVG files; `telegram.svg` renders cleanly at 16px..28px.
- [x] `docs/competition.md` logs Telegram logo source, trademark note, and new integration details.
**Verification:**
- [x] Inspect SVG markup and verify frontend builds cleanly.
**Dependencies:** None
**Files likely touched:** `frontend/src/assets/integrations/telegram.svg`, `frontend/src/assets/integrations/google-calendar.svg`, `frontend/src/assets/integrations/google-docs.svg`, `docs/competition.md`
**Estimated scope:** S

## Task 8: Frontend Integrations Catalog (Claude-style Workspace drill-down, Calendar, Telegram, Webhook)
**Description:** Keep 1 `google-workspace` card in `INTEGRATIONS_CATALOG` backed by 1 `drive.file` connection, add clickable Drive/Sheets/Docs product sub-details inside `IntegrationDetailSheet` (with `← Google Workspace` back button), activate `google-calendar` and `telegram` connectors, split `webhook-telegram` into `telegram` + `webhook` (`coming_soon`, `WebhookIcon`), alias `?connector=webhook-telegram` to `telegram`, add `google-calendar-api.ts` & `telegram-api.ts`, add `/settings/integrations/google-calendar` callback route (disable `detectSessionInUrl`), and extend `useIntegrationsStatus.ts`.
**Acceptance criteria:**
- [x] Clicking `Google Workspace` shows clickable Drive, Sheets, and Docs items opening dedicated sub-detail views with a Back button.
- [x] `Google Calendar` connects/disconnects via isolated `/settings/integrations/google-calendar` callback with `https://accounts.google.com` URL check.
- [x] `Telegram` generates a validated `https://t.me/` deep link, toggles `notify_approvals`, and disconnects cleanly.
- [x] `Webhook` shows separately as `Segera hadir` with `WebhookIcon`.
**Verification:**
- [x] `cd frontend && bun test tests/integrations-ui.test.ts`
**Dependencies:** Tasks 4, 6, 7
**Files likely touched:** `frontend/src/features/settings/components/integrations/*`, `frontend/src/features/settings/api/google-calendar-api.ts`, `frontend/src/features/settings/api/telegram-api.ts`, `frontend/src/features/settings/hooks/useIntegrationsStatus.ts`, `frontend/src/features/settings/pages/google-calendar-callback.page.tsx`, `frontend/src/routes/index.tsx`, `frontend/src/lib/supabase.ts`
**Estimated scope:** L (decompose sub-detail component cleanly)

## Task 9: Frontend Approvals & Chat support for Calendar + Telegram
**Description:** Add `google_calendar_event_create` and `google_calendar_event_update` to frontend approval schemas, formatters, manual-only guards (`isManualOnlyActionType`), audit event labels (including Calendar & Telegram events), Calendar preview component, and `chat-part-mapper.ts` tool labels + draft summaries.
**Acceptance criteria:**
- [x] Calendar drafts render clean Indonesian event preview (title, start/end WIB, calendar, location, description) and hide `session`/`always` auto-approve buttons in `ChatDraftCard`.
- [x] Audit log labels cover all new Calendar and Telegram events.
**Verification:**
- [x] `cd frontend && bun test tests/approval-google-calendar.test.ts`
**Dependencies:** Tasks 5, 6, 8
**Files likely touched:** `frontend/src/features/approvals/types/schema.ts`, `frontend/src/features/approvals/utils/*`, `frontend/src/features/approvals/components/approval-google-calendar-preview.tsx`, `frontend/src/features/approvals/components/approval-payload-preview.tsx`, `frontend/src/features/chat/utils/chat-part-mapper.ts`, `frontend/src/features/chat/components/chat-draft-card.tsx`, `frontend/src/features/settings/components/audit-log-row.tsx`, `frontend/src/features/settings/components/workspace-policies-section.tsx`
**Estimated scope:** M

## Task 10: Docs sync, full verification & cleanup
**Description:** Update `CODEBASE.md`, `docs/backend.md`, `docs/frontend.md`, and `docs/database.md` to reflect the new modules/tables/routes, run full backend and frontend test/typecheck/lint/build verification, fix any issues, and delete ephemeral root `TODOLIST.md`.
**Acceptance criteria:**
- [x] Backend `bun run test && bun run typecheck && bun run build` exits 0.
- [x] Frontend `bun run test && bun run lint && bun run build` exits 0.
- [x] Root `TODOLIST.md` deleted after all items hit `[x]`.
**Verification:**
- [x] Full suite outputs reported accurately.
**Dependencies:** Tasks 1-9
**Files likely touched:** `CODEBASE.md`, `docs/backend.md`, `docs/frontend.md`, `docs/database.md`, `TODOLIST.md`
**Estimated scope:** S
