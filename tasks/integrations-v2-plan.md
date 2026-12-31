# Implementation Plan: Integrations v2 (Claude-Style Google Workspace, Google Calendar & Telegram)

## Overview
Upgrade Artha's Integrations experience with three cohesive capabilities: (1) a Claude-style single **Google Workspace** card backed by one shared `drive.file` connection that opens a rich detail sheet with clickable Drive, Sheets, and Docs sub-details (plus clean `google-calendar.svg`, `google-docs.svg`, and new `telegram.svg` assets, splitting `webhook-telegram` into `telegram` and `webhook`), (2) an isolated **Google Calendar** MVP integration (`calendar.events.owned` + `calendar.calendarlist.readonly`, direct `fetch` REST client, read tools with Level-2 prompt-injection wrapping, and manual-only HITL draft/execute actions), and (3) a single Artha-operated **Telegram Bot** MVP integration (`telegram_connections` + hashed one-time Postgres deep-link nonces, secret-token-verified webhook, and one-way HTML approval notifications linking to `/approvals?draft=<id>`). Also fixes the shared Google OAuth `revoke` blast radius across Gmail, Google Workspace, and Google Calendar.

## Architecture Decisions
- **Google Workspace UI:** Keep **1 card** (`google-workspace`) and **1 OAuth grant** (`drive.file` in `google_workspace_connections`). Inside `IntegrationDetailSheet`, render clickable Drive, Sheets, and Docs product rows/tiles that navigate into per-product sub-detail views (`← Google Workspace`) showing product-specific capabilities, tools, and example prompts.
- **Google OAuth Revoke Guard:** Per Google OAuth 2.0 docs, `POST https://oauth2.googleapis.com/revoke` revokes all scopes granted to the GCP project for that user. Add `backend/src/lib/google-revoke-guard.ts` so disconnect endpoints only call `/revoke` when zero other active Google connectors remain for that `user_id` (otherwise remove only the local DB row).
- **Google Calendar Isolation & HITL:** Separate `google_calendar_connections` table, callback `/settings/integrations/google-calendar`, `include_granted_scopes: false`, scopes `calendar.events.owned` + `calendar.calendarlist.readonly`. Read outputs wrapped with `wrapUntrustedLevel2Data('google_calendar', ...)`. Write actions (`google_calendar_event_create`, `google_calendar_event_update`) are strictly **manual-only** (`action_drafts`, never persisted to `workspace_action_policies` or `chat_session_policies`), `sendUpdates: 'none'`, default `Asia/Jakarta`, deterministic lowercase `base32hex` event `id` for idempotent `events.insert`.
- **Telegram Bot Model & HITL:** Single Artha-operated bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` in `backend/.env`). Deep-link `?start=<token>` backed by SHA-256 hashed one-time nonces in Postgres `telegram_link_nonces` (10-min TTL). Webhook validates `X-Telegram-Bot-Api-Secret-Token` with `safeTokenEqual()`. Outbound notifications use `parse_mode: 'HTML'` (escaped) + `url` button to `/approvals?draft=<id>` (no financial `callback_query` approve/reject). Handles `migrate_to_chat_id`, `my_chat_member` (`kicked`/`left` -> `needs_reconnect`), `429 retry_after`, and `403` -> `needs_reconnect`.
- **Webhook Card Split:** Split `webhook-telegram` into `telegram` (available when configured, `telegram.svg`) and `webhook` (`coming_soon`, `WebhookIcon`), aliasing legacy `?connector=webhook-telegram` to `telegram`.
- **Zero New Dependencies:** Direct `fetch` + Zod validation matching existing `google-oauth.ts` / `gmail-api.ts` / `google-drive-api.ts` patterns.

## Task List

### Phase 1: Foundation & Migrations
- [x] Task 1: Google OAuth Calendar helpers & shared revoke guard
- [x] Task 2: SQL migration for Calendar, Telegram, and Calendar action types
- [x] Task 3: Backend env config & Google Calendar REST client

### Checkpoint: Foundation
- [x] Unit tests for OAuth helpers, revoke guard, env, and Calendar REST client pass

### Phase 2: Google Calendar Vertical Slice
- [x] Task 4: Backend `google-calendar` module & routes
- [x] Task 5: Manual-only Calendar approvals, executor, and chat tools

### Checkpoint: Google Calendar Backend
- [x] Calendar module, executor, and tool tests pass; backend typechecks and builds

### Phase 3: Telegram Bot Vertical Slice
- [x] Task 6: Telegram Bot API client, module, webhook, and approval notifier

### Checkpoint: Telegram Backend
- [x] Telegram API, webhook security, nonce consumption, and notifier tests pass

### Phase 4: Assets, Frontend Catalog Drill-Down, Calendar & Telegram UI
- [x] Task 7: Clean integration SVG assets & update `docs/competition.md` attribution
- [x] Task 8: Frontend catalog (Claude-style Workspace drill-down, Calendar, Telegram, Webhook) + OAuth callback
- [x] Task 9: Frontend approvals preview, audit labels, and chat tool mapping for Calendar & Telegram

### Checkpoint: Complete
- [x] Task 10: Sync technical docs, run full backend + frontend verification, and remove root `TODOLIST.md`

## Risks and Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| `oauth2.googleapis.com/revoke` invalidates sibling Google connectors | High | Revoke guard checks remaining active Gmail/Workspace/Calendar rows before calling Google `/revoke`; disconnect copy discloses shared Google Account behavior |
| In-memory nonce loss on webhook/deep-link | High | Store SHA-256 hashed nonces in Postgres `telegram_link_nonces` with atomic `consumed_at` update |
| Webhook spoofing on `POST /api/telegram/webhook` | High | Require configured `TELEGRAM_WEBHOOK_SECRET` and compare `X-Telegram-Bot-Api-Secret-Token` using `safeTokenEqual()` |
| Duplicate Calendar event creation on job retry | Medium | Derive deterministic lowercase `base32hex` event `id` from draft ID; treat HTTP `409` duplicate as already created |
| External Google Console / `@BotFather` credentials missing locally | Low | Gracefully report `configured: false` with clear Indonesian UI status; unit tests cover full flows with mocks |
| Prompt injection in Calendar event titles/descriptions | High | Wrap all read outputs with `wrapUntrustedLevel2Data('google_calendar', ...)` and keep write actions manual-only |
