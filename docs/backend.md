# Backend Architecture & Contracts

Guide for `backend/` (Hono API server on Bun, ESM `nodenext`, Supabase Postgres). Check [backend/package.json](../backend/package.json) for current dependency versions and scripts.

## Modular 6-File Pattern

Generate new modules with `cd backend && bun run make:modules <name...> [--minimal] [--no-route] [--force]`. Reference implementation: `backend/src/modules/approvals/`.

| File | Responsibility |
| :--- | :--- |
| `<name>.route.ts` | Create Hono sub-router (`<name>Route`) and bind handlers; auto-mounted in `src/routes/index.ts` via `bun run routes:sync` |
| `<name>.controller.ts` | Resolve auth, validate inputs via request helpers, call service, return `successResponse()` |
| `<name>.service.ts` | Domain rules, state transitions, audit logging, and repository adapter (or delegates to `<name>.repository.ts` when extracted) |
| `<name>.request.ts` | Zod schemas and parsers for params, query, and JSON body |
| `<name>.dto.ts` | Internal input/output types and repository interface only (no runtime DB adapters) |
| `<name>.resource.ts` | Map DB rows to public response shape and omit internal fields |

Optional role-named sub-files when a module grows beyond the 6-file layout (see [AGENTS.md](../AGENTS.md) for the file-size rule): `<name>.repository.ts` (Supabase/SQL adapter), `<name>.schemas.ts` (shared DB column lists and Zod row schemas), and `<name>.transactions.ts` (transactional SQL workflows). Shared Postgres URL, `timestampSchema`, and unique-violation helpers live in [backend/src/lib/db-helpers.ts](../backend/src/lib/db-helpers.ts).

### Layering & Modularity

- Keep dependency flow strictly one-way: `route -> controller -> service -> lib / config / exceptions`.
- Keep each file scoped to one responsibility. Extract shared helpers, pure mappers, and sub-modules when a file grows beyond a single cohesive concern.
- Use `.js` extensions on all relative TypeScript imports (`module: "nodenext"`) and `import type` for type-only imports (`verbatimModuleSyntax: true`).
- `backend/tsconfig.json` enforces `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `verbatimModuleSyntax`.

## HTTP Envelope & Error Handling

Every API response uses [backend/src/helpers/response.ts](../backend/src/helpers/response.ts):

- Success: `{ success: true, message: string, data: T }` via `successResponse(c, data, message?, statusCode?)`
- Error: `{ success: false, message: string }` via `errorResponse(c, message, statusCode?)`

Throw `new AppException(statusCode, message)` from [backend/src/exceptions/app-exception.ts](../backend/src/exceptions/app-exception.ts) for expected domain or HTTP errors. `statusCode` is typed as Hono `ContentfulStatusCode` (statuses with response bodies, not raw `number` or `204`). [backend/src/middleware/error-handler.ts](../backend/src/middleware/error-handler.ts) maps `AppException` and `HTTPException` to `errorResponse()` and turns unexpected errors into `500`.

Routes mount under `/api` in [backend/src/app.ts](../backend/src/app.ts) (`corsMiddleware` on `/api/*`, global `onError`, JSON `404`). Run `bun run routes:sync` whenever module routes change (automatically run by `dev`, `typecheck`, and `build`).

## Active Endpoints

- `/api/health` ([health.route.ts](../backend/src/modules/health/health.route.ts)):
  - `GET /api/health` (public readiness check returning liveness, uptime, `supabaseConfigured`, `aiConfigured`)
- `/api/auth` ([auth.route.ts](../backend/src/modules/auth/auth.route.ts)):
  - `GET /api/auth/config` (public; returns `{ no_login_mode }` from `NO_LOGIN_MODE` without exposing demo credentials)
  - `POST /api/auth/demo` (public, rate-limited per client and globally; returns `404` when `NO_LOGIN_MODE=false`, otherwise signs in the configured demo account via a stateless anon client and returns real Supabase tokens)
  - `GET /api/auth/session` (`requireAuth`)
  - `GET /api/auth/me` (`requireAuth`)
  - `PATCH /api/auth/me` (`requireAuthStrict`)
  - `POST /api/auth/logout` (`requireAuthStrict`)
- `/api/workspaces` ([workspaces.route.ts](../backend/src/modules/workspaces/workspaces.route.ts)):
  - `GET /api/workspaces` (`requireAuth`, auto-ensures one default workspace if missing)
  - `GET /api/workspaces/:id` (`requireAuth`, owner check via `assertWorkspaceAccess`)
  - `POST /api/workspaces` (`requireAuth`, accepts optional whitelisted `icon` defaulting to `'store'`)
  - `PATCH /api/workspaces/:id` (`requireAuth`, supports `name`, `slug`, `icon`, and atomic default promotion)
  - `PATCH /api/workspaces/:id/default` (`requireAuth`)
  - `DELETE /api/workspaces/:id` (`requireAuthStrict`, blocks deleting default or last workspace with `409`; direct PostgREST `DELETE` is revoked from `authenticated` and storage cleanup runs best-effort with structured logging)
- `/api/approvals` ([approvals.route.ts](../backend/src/modules/approvals/approvals.route.ts), requires `requireAuth` + `requireWorkspace`):
  - `GET /api/approvals` (supports `status`, `action_type`, escaped search `q`, `limit`, `offset`, returning `{ items, meta: { total, limit, offset, counts } }` with cross-status `counts` scoped to `(user_id, workspace_id)`)
  - `GET /api/approvals/:id` (returns enriched detail including concise `contact`, `context_file` metadata with 5-minute `signed_url` guarded by `isDeletableContextStoragePath` and omitting raw `storage_path`, plus sanitized `audit_trail`)
  - `POST /api/approvals` (validates `contact_id` and `context_file_id` inside active workspace)
  - `PATCH /api/approvals/:id` (`requireAuthStrict`, edits a `pending_review` draft only; requires `expected_updated_at` and returns `409` when the draft changed or was decided. Accepts field-level edits merged into the stored payload by [approvals.edit.ts](../backend/src/modules/approvals/approvals.edit.ts), clears stale `details` and item subtotals, and logs `approval_edited` with the previous content. The audit row is written after the update, not in the same transaction)
  - `PATCH /api/approvals/:id/decision` (`requireAuthStrict`, optional `decision_note` max 500 persisted as `rejection_reason` on reject, optional `permission_scope?: 'once' | 'session' | 'always'` on approve saved transactionally to `chat_session_policies`/`workspace_action_policies`, atomic outbox enqueue with `workspace_id` on approve)
  - `POST /api/approvals/:id/retry` (`requireAuthStrict`, atomic `failed -> approved` transition clearing `execution_error`, incrementing `retry_count`, logging `approval_retried`, and enqueueing with versioned `exec:<id>:retry:<retry_count>`)
  - `DELETE /api/approvals/:id`
- `/api/background-jobs` ([background-jobs.route.ts](../backend/src/modules/background-jobs/background-jobs.route.ts), requires `requireAuth` + `requireWorkspace`):
  - `GET /api/background-jobs` (reads `job_queue` scoped to `(user_id, workspace_id)`, supports public `status` `queued`/`active`/`completed`/`failed` and `limit` 1-100 default 20, returns `{ items }` with `progress` and `error_message` only for failed jobs; `payload`, locks, and `worker_id` are never exposed)
- `/api/gmail` ([gmail.route.ts](../backend/src/modules/gmail/gmail.route.ts), per user, not workspace scoped): `GET` returns `{ available, email }`; `POST /auth-url` returns the Google consent URL; `POST /connect` exchanges `{ code, state }` (`state` is encrypted, bound to the user, and valid for 10 minutes); `DELETE` removes the connection and calls Google `/revoke` only when no sibling Google connector (`google-workspace`, `google-calendar`) remains active ([google-revoke-guard.ts](../backend/src/lib/google-revoke-guard.ts)); `PATCH /settings` updates inbox sync settings; `POST /sync` queues a sync; `GET /messages` and `GET /messages/:id` read synced mail. Mutations use `requireAuthStrict`, and the refresh token is never returned
- `/api/google-workspace` ([google-workspace.route.ts](../backend/src/modules/google-workspace/google-workspace.route.ts), per user, `drive.file` scope): manages Google Drive, Sheets, and Docs connection, Picker token issuance, linked file sync, on-demand native export download (`GET /files/:id/download` as `.docx` for Docs and `.xlsx` for Sheets via [google-workspace.download.ts](../backend/src/modules/google-workspace/google-workspace.download.ts)), and guarded `/revoke`
- `/api/google-calendar` ([google-calendar.route.ts](../backend/src/modules/google-calendar/google-calendar.route.ts), per user, isolated `calendar.events.owned` + `calendar.calendarlist.readonly` grant): `GET /`, `POST /auth-url`, `POST /connect`, `DELETE /` (guarded `/revoke`), `PATCH /settings` (`default_calendar_id`, `target_workspace_id`), `GET /calendars`, and `GET /events`. Calendar draft actions (`google_calendar_event_create`, `google_calendar_event_update`) are strictly manual-only HITL (`sendUpdates: 'none'`, `Asia/Jakarta`, deterministic `base32hex` event IDs)
- `/api/telegram` ([telegram.route.ts](../backend/src/modules/telegram/telegram.route.ts)): `POST /webhook` (verified via timing-safe `X-Telegram-Bot-Api-Secret-Token`, handles SHA-256 hashed single-use `/start` nonces, `migrate_to_chat_id`, and `my_chat_member` kicks), `GET /`, `POST /link-url`, `PATCH /settings` (`notify_approvals`, `target_workspace_id`), and `DELETE /`. Outbound approval notifications are one-way HTML messages with an inline `url` button to `/approvals?draft=<id>` ([telegram-approval-notifier.ts](../backend/src/jobs/handlers/telegram-approval-notifier.ts)); raw `chat_id` is stripped in `telegram.resource.ts`
- `/api/chat` ([chat.route.ts](../backend/src/modules/chat/chat.route.ts), requires `requireAuth` + `requireWorkspace`):
  - `POST /api/chat/conversations`
  - `GET /api/chat/conversations` (ordered pinned-first: `pinned_at desc nulls last, updated_at desc`; exposes `pinned_at: string | null`)
  - `PATCH /api/chat/conversations/:id` (rename)
  - `PATCH /api/chat/conversations/:id/pin` (`requireAuth` + `requireWorkspace`, strict `{ pinned: boolean }`, updates `pinned_at` without bumping `updated_at`, returns `ConversationResource`)
  - `DELETE /api/chat/conversations/:id` (`requireAuthStrict` + `requireWorkspace`, runs [chat-delete.transactions.ts](../backend/src/modules/chat/chat-delete.transactions.ts) with `pg_advisory_xact_lock(hashtextextended($1, 0))` and `for update` scoped by `(id, user_id, workspace_id)`, returns `409` if any run is `queued`, `running`, or `waiting_input`, leaves `action_drafts` intact via `on delete set null` on `action_drafts.session_id`, and returns `{ deleted: true, id }`)
  - `POST /api/chat/conversations/:id/rewind` (`message_id` of a user message; deletes it and every later message, rejects their pending drafts, `409` while a run is active)
  - `POST /api/chat/autocomplete`
  - `GET /api/chat/conversations/:id` (includes `mode`, per-message `context_files`, safe `metadata.ask_user`, `latest_run_reasoning_steps` scrubbed multiline up to `1000` chars, plus optional `latest_run_task_plan` and `latest_run_hit_max_steps`)
  - `POST /api/chat/messages` (optional `mode: 'plan' | 'manual' | 'auto' | 'allow'`, optional `context_file_ids` max 5 validated against active workspace, Postgres burst/daily `429` limits, atomic outbox `202 Accepted` with `workspace_id`)
  - `GET /api/chat/runs/:runId` (includes `tool_calls`, `reasoning_steps`, `task_plan` defaulting to `null`, and `hit_max_steps` defaulting to `false`)
  - `POST /api/chat/runs/:runId/cancel` (`409` on terminal state)
  - `GET /api/chat/runs/:runId/events` (replayable SSE via `Last-Event-ID` / `?afterSeq=`; includes `result_summary`, `error_message`/`error`, `ask_user_requested`, `plan_updated`, `loop_detected`, and optional `hit_max_steps` on `run_completed`)
  - `GET /api/chat/policies` (lists active `workspace_action_policies`)
  - `DELETE /api/chat/policies/:actionType` (revokes an `always` workspace action policy)
- `/api/contexts` ([contexts.route.ts](../backend/src/modules/contexts/contexts.route.ts), requires `requireAuth` + `requireWorkspace`):
  - `GET /api/contexts`
  - `GET /api/contexts/:id`
  - `POST /api/contexts/register`
  - `POST /api/contexts/upload` (`bodyLimit` 16 MB, signature + raster magic-byte validation)
  - `GET /api/contexts/:id/download`
  - `DELETE /api/contexts/:id`
- `/api/notifications`: `GET /`, `PATCH /read-all`, `PATCH /:id/read` (`requireAuth` + `requireWorkspace`)
- `/api/audit-logs`: `GET /` (`requireAuth` + `requireWorkspace`; draft entries include `draft_title`, `null` when the draft was deleted)
- `/api/products`: `GET /`, `POST /`, `PUT /:id` (`requireAuth` + `requireWorkspace`; lists at most 1000. `PUT` needs `expected_stock_qty` and returns `409` when the stock changed meanwhile or the SKU is taken)
- `/api/contacts`: `GET /`, `POST /`, `PUT /:id` (`requireAuth` + `requireWorkspace`; lists at most 1000)
- `/api/skills`: `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id` (`requireAuth` + `requireWorkspace`)
- `/api/bug-reports`: `GET /`, `POST /`, `POST /:id/retry`, `GET /:id/screenshot` (`requireAuth` + `requireWorkspace`; `POST` accepts JSON or `multipart/form-data` with an optional `screenshot` image (PNG/JPG/WebP, max 5 MB, magic-byte checked), validates `title` 3-120, `description` 10-4000 chars, optional `category` (`ui`/`chat`/`email`/`sync`/`other`), and optional `page_url`/`user_agent`, enforces `BUG_REPORT_DAILY_LIMIT` per user per rolling 24 hours, stores a `BUG-00001`-style code, diagnostic context, `request_id`, and screenshot object metadata in `bug_reports`, uploads the screenshot to the private `bug-report-screenshots` bucket and cleans it up if the row insert fails, enqueues `bug_report_sync` on `job_queue`; `GET` lists only the caller's reports in the active workspace ordered newest first, `limit` 1-50 default 20; `POST /:id/retry` resets only `failed` reports without a GitHub issue, increments `retry_count`, and re-enqueues with key `bug_report_sync:<id>:retry:<retry_count>`; `GET /:id/screenshot` returns a 5-minute signed URL for the caller's own report). [bug-report-sync.ts](../backend/src/jobs/handlers/bug-report-sync.ts) creates the GitHub issue via [github-issues.ts](../backend/src/lib/github-issues.ts) with the category label, diagnostic context, and screenshot filename in the body, marks the row `synced`, then emails `BUG_REPORT_NOTIFY_EMAIL` through the shared Gmail sender with the screenshot attached as a file; retryable GitHub errors retry up to 3 attempts and then mark `failed` while keeping the row
- `/api/preferences`: `GET` and `PUT` on `/` (user) and `/workspace` (active workspace)
- `/api/dashboard`: `GET /`, `PUT /layout`

## Chat Agent Runtime & Trace Contracts

- **Step budget:** `DEFAULT_AI_MAX_STEPS = 8` in [backend/src/config/env.ts](../backend/src/config/env.ts) and `DEFAULT_MAX_STEPS = 8` in [run-orchestrator.helpers.ts](../backend/src/modules/chat/agent/run-orchestrator.helpers.ts) (hard bounds `1..12` via `AI_MAX_STEPS`).
- **Task plan tool (`update_task_plan`):** [task-plan.tool.ts](../backend/src/modules/chat/tools/task-plan.tool.ts) provides a provider-agnostic, state-only tool (zero DB writes, zero business side effects) registered in all modes and wrapped with `wrapToolForObservability`. It validates `{ summary?, items }` (`1..8` items, `id` sanitized `[a-z0-9_-]` `1..40`, `title` `1..140`, `status` in `'pending' | 'in_progress' | 'completed' | 'blocked'`, optional `note` `<= 240`, optional `summary` `<= 200`), strips control/bidi chars, and scrubs strings via `sanitizeJobError`. [run-orchestrator.ts](../backend/src/modules/chat/agent/run-orchestrator.ts) emits a single authoritative `plan_updated` event (`{ step_number, summary, items }`) to `public.agent_run_events` (zero SQL migration required because `event_type` is unbounded `text`).
- **Mode-aware draft filtering:** in [run-orchestrator.helpers.ts](../backend/src/modules/chat/agent/run-orchestrator.helpers.ts), `mode === 'plan'` omits all 8 draft tools (`create_action_draft`, `draft_google_sheet_*`, `draft_google_doc_*`, `draft_google_calendar_event_*`) from registration as defense-in-depth alongside the runtime mode checks inside each draft tool file. The shared `DRAFT_TOOL_NAMES` set (and `extractDraftIdsFromToolCalls`) lives in [chat-draft-status.helper.ts](../backend/src/modules/chat/chat-draft-status.helper.ts) and is reused by [run-tool-observer.ts](../backend/src/modules/chat/agent/run-tool-observer.ts) so all 8 draft tools preserve `draft_id` when tool results exceed 500 chars.
- **Loop guard (`loop_detected`):** [run-loop-guard.ts](../backend/src/modules/chat/agent/run-loop-guard.ts) exports `createToolLoopGuard({ maxIdenticalCalls = 2, maxIdenticalErrors = 2 })`, fingerprinting `(toolName + sortedJson(args))` without blocking distinct `update_task_plan` progress updates. The first repeat emits `loop_detected` (`{ step_number, tool_name, repeat_count, action: 'warn' }`) with feedback so the model can adapt; the second consecutive repeat emits `action: 'stop'` and triggers `shouldStop() === true` inside `stopWhen`.
- **Max-step fallback (`hit_max_steps`):** when `stepsUsed >= maxSteps && lastFinishReason === 'tool-calls'`, `run-orchestrator.ts` persists `hit_max_steps: true` in `assistantMessage.metadata` and [run-orchestrator-finish.helper.ts](../backend/src/modules/chat/agent/run-orchestrator-finish.helper.ts) includes it in `run_completed`. If `result.text.trim() === ''`, `buildEmptyFinalTextFallback` in `run-orchestrator.helpers.ts` writes an honest Bahasa Indonesia fallback listing unfinished (`pending`, `in_progress`, or `blocked`) task-plan items.
- **Multiline reasoning scrubbing:** [run-reasoning.helper.ts](../backend/src/modules/chat/agent/run-reasoning.helper.ts) (re-exported by `run-orchestrator.helpers.ts`) implements `sanitizeReasoningText(raw, maxChars = 1000)`, scrubbing each line separately via `sanitizeJobError` while preserving `\n` breaks (collapsing 3+ blank lines to `\n\n`) and dropping lines equal to `'Job execution failed.'`. `extractReasoningStepsFromEvents` passes `1000`.
- **Reload hydration & resources:** [chat-run-events.helper.ts](../backend/src/modules/chat/chat-run-events.helper.ts) (re-exported by [chat.service.ts](../backend/src/modules/chat/chat.service.ts)) extracts `latest_run_task_plan` / `task_plan` via strict Zod validation on the latest valid `plan_updated` event by `seq` (ignoring malformed events safely, scrubbing strings) and extracts `latest_run_hit_max_steps` / `hit_max_steps` from the latest `run_completed` event (`hit_max_steps === true`). [chat.resource.ts](../backend/src/modules/chat/chat.resource.ts) exposes optional `latest_run_task_plan` and `latest_run_hit_max_steps` on `ConversationDetailResource` only when defined, and `task_plan` (default `null`) plus `hit_max_steps` (default `false`) on `RunDetailResource`.
- **Prompt alignment & `attached_files` metadata injection:** [prompts.ts](../backend/src/modules/chat/agent/prompts.ts) aligns `@` (`Stok & Kontak`) vs `#` (`Files`) in entity-context headers, documents `update_task_plan` usage, and keeps `MODE_INSTRUCTIONS` aligned with all 8 draft tools and manual-only Google Workspace/Calendar rules. [agent.repository.ts](../backend/src/modules/chat/agent/agent.repository.ts) wires `attachContextFilesToMessages` (via `chat-attachments.helper.ts`, filtered by `user_id` and `workspace_id`) inside `listConversationMessages` so live runs populate `triggerMessage.context_files`. When present, [mentioned-entities.helper.ts](../backend/src/modules/chat/agent/mentioned-entities.helper.ts) appends a compact `<untrusted_data level="2" source="attached_files">` summary containing only sanitized `{ id, name, mime_type, source_type }` (no raw content), escaped with `wrapUntrustedLevel2Data`.

## Auth, Supabase & Security Gotchas

- **Service role bypasses RLS:** [backend/src/lib/supabase.ts](../backend/src/lib/supabase.ts) creates a singleton admin client using `SUPABASE_SERVICE_ROLE_KEY`. Enforce record ownership (`eq('user_id', userId).eq('workspace_id', workspaceId)`) explicitly in every workspace-scoped repository query; never rely on RLS when querying through `getSupabaseAdmin()`.
- **Workspace middleware & header:** [backend/src/middleware/workspace.ts](../backend/src/middleware/workspace.ts) reads `X-Workspace-Id`, validates UUID format (`400`), calls `assertWorkspaceAccess(user.id, workspaceId)` (`404` when missing or owned by another user), and stores `workspaceId` / `workspace` on the Hono context with zero silent fallback. Background jobs carry `workspace_id` in both `public.job_queue.workspace_id` and job payloads, verified again in `execute-approval.ts` and `run-orchestrator.ts`.
- **Image reading jobs:** when `AI_VISION_MODEL` is set, the worker scans every 5 seconds for `context_files` images still `pending` ([read-image-scheduler.ts](../backend/src/jobs/read-image-scheduler.ts)) and enqueues one `read_image` job each (5 attempts). [read-image.ts](../backend/src/jobs/handlers/read-image.ts) stores the validated receipt data in `ai_extracted_json` and never creates drafts. When the variable is empty, images stay `pending`; there is no fallback to `AI_MODEL`, because a text-only model may invent receipt content
- **Email jobs:** executing `purchase_order_draft`, `invoice_draft`, or `followup_message` (unless `payload.channel` names a non-email channel) enqueues one `send_email` job in the same transaction (`email:contact:<draft_id>`). [send-email.ts](../backend/src/jobs/handlers/send-email.ts) sends only to the draft contact's stored email, with the owner's email as `Reply-To`. Subject resolution uses `payload.email_subject` / `payload.subject`, then the draft `title` for `followup_message`, then a default template subject (`Pesanan barang`, `Tagihan`, or `Pesan dari <sender>`). Body uses `payload.email_body` when present, otherwise a plain-text template. Missing email or incomplete content skips sending with an in-app notification; SMTP failures retry up to 3 times. After a successful send, a second job (`email:owner:<draft_id>`) emails the owner when `profiles.notify_email` is `true`.
- **Email design:** [email-layout.ts](../backend/src/lib/email-layout.ts) renders user-to-user contact emails (`renderPersonalEmailHtml`) as plain HTML without the Artha card, logo, or footer, while Artha system notifications (`renderEmailHtml` for owner notifications and developer bug reports) use the structured Artha card layout. Every interpolated value is escaped, rich HTML is sanitized, and a plain-text version is always sent alongside the HTML.
- **Email sender:** [mailer.ts](../backend/src/lib/mailer.ts) sends contact emails through the Gmail API as the owner's connected Gmail (`gmail_connections`), or through Resend (`RESEND_FROM_EMAIL`, default `notifications@tryartha.biz.id`) with the owner as `Reply-To` when none is connected. A revoked connection fails the job instead of silently switching sender, and the failure notification asks the owner to reconnect. Owner notification emails use `sendEmail` (Resend `notifications@tryartha.biz.id`, falling back to `GMAIL_USER` SMTP only when `RESEND_API_KEY` is empty). Developer bug-report emails use `sendDeveloperEmail`, which always sends through the shared `GMAIL_USER` Gmail SMTP account (`arthanotifikasi@gmail.com`).
- **Lazy initialization:** `getSupabaseAdmin()` throws `AppException(500, ...)` on first call if `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing, rather than failing at server boot.
- **Strict auth posture:** [backend/src/middleware/auth.ts](../backend/src/middleware/auth.ts) exports `requireAuth` and `requireAuthStrict` (the legacy `resolveOptionalUserId` helper and `findDefaultUserId()` fallback were removed). High-impact mutations (`PATCH /api/auth/me`, `POST /api/auth/logout`, `PATCH /api/approvals/:id/decision`, `DELETE /api/workspaces/:id`) use `requireAuthStrict`.
- **Validate DB rows at the boundary:** Select explicit column allowlists and parse returned rows with Zod. Postgres `numeric` columns arrive as `number | string | null`; normalize them in `*.resource.ts`.
- **Strip internal fields:** Resource mappers omit `user_id`, `owner_id`, `idempotency_key`, raw tool `args`, and internal error traces.
- **CORS:** [backend/src/middleware/cors.ts](../backend/src/middleware/cors.ts) allows `env.frontendUrl` with `Authorization`, `Content-Type`, and `X-Workspace-Id` headers.

## Environment Variables

| Key | Read By | Purpose |
| :--- | :--- | :--- |
| `PORT` | `src/config/env.ts` | HTTP port (default `3000`) |
| `FRONTEND_URL` | `src/config/env.ts` | Allowed CORS origin (default `http://localhost:5173`) |
| `SUPABASE_URL` | `src/config/env.ts` | Supabase project URL |
| `SUPABASE_ANON_KEY` | `src/config/env.ts` | User-scoped Supabase auth verification client |
| `SUPABASE_SERVICE_ROLE_KEY` | `src/config/env.ts` | Server-only Supabase admin key |
| `DATABASE_URL` | `src/cli/lib/db.ts`, `src/jobs/job-queue.ts` | Postgres Session pooler URI (port `5432`) for migrations, transactional outbox, and worker. The shared pool allows 15 clients, so each API or worker process opens at most 2 and releases idle ones after 30 seconds |
| `AUTH_VERIFY_MODE` | `src/config/env.ts` | `claims` (default) or `strict` |
| `NO_LOGIN_MODE` | `src/config/env.ts`, `src/modules/auth/` | `true` or `false` (default `false`); exposes `GET /api/auth/config` and enables rate-limited `POST /api/auth/demo` for judge/demo auto-login without bypassing `requireAuth` |
| `DEMO_USER_EMAIL`, `DEMO_USER_PASSWORD` | `src/config/env.ts`, `src/modules/auth/auth.service.ts` | Server-only credentials for the single demo Supabase Auth account; required when `NO_LOGIN_MODE=true` and never sent to the browser |
| `APP_ENCRYPTION_KEY` | `src/config/env.ts` | Optional 32-byte key (64-char hex or canonical base64) |
| `RESEND_API_KEY` | `src/config/env.ts`, `src/lib/mailer.ts` | Optional Resend API key used for outbound emails when no connected Gmail sender is provided; takes precedence over `GMAIL_USER` / `GMAIL_APP_PASSWORD` SMTP (server-only) |
| `RESEND_FROM_EMAIL` | `src/config/env.ts`, `src/lib/mailer.ts` | Sender email address for Resend API deliveries (default `notifications@tryartha.biz.id`) |
| `GMAIL_USER` | `src/config/env.ts`, `src/lib/mailer.ts` | Gmail address used as the sender for `send_email` jobs |
| `GMAIL_APP_PASSWORD` | `src/config/env.ts`, `src/lib/mailer.ts` | Google App Password for `GMAIL_USER` (server-only, requires 2-Step Verification) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `src/config/env.ts`, `src/lib/google-oauth.ts` | OAuth web client for Gmail, Google Workspace (`drive.file`), and Google Calendar (`calendar.events.owned`, `calendar.calendarlist.readonly`) (server-only, also needs `APP_ENCRYPTION_KEY`); authorized redirect URIs are `<FRONTEND_URL>/settings/gmail`, `<FRONTEND_URL>/settings/integrations/google`, and `<FRONTEND_URL>/settings/integrations/google-calendar` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | `src/config/env.ts`, `src/lib/telegram-api.ts` | Optional official Artha Telegram Bot credentials for deep-link account pairing, secret-verified webhook handling, and one-way approval notifications (server-only) |
| `AI_PROVIDER` | `src/config/env.ts`, `src/lib/ai.ts` | `openai-compatible` (default), `google`, or `groq` |
| `AI_BASE_URL` | `src/config/env.ts`, `src/lib/ai.ts` | Required HTTP/HTTPS base URL for `openai-compatible` (no userinfo/query/hash) |
| `AI_API_KEY` | `src/config/env.ts`, `src/lib/ai.ts` | Provider API key (server-only) |
| `AI_MODEL` | `src/config/env.ts`, `src/lib/ai.ts` | Model identifier for active provider |
| `AI_VISION_MODEL` | `src/config/env.ts`, `src/jobs/handlers/read-image.ts` | Optional image-capable model on the same `AI_PROVIDER`; empty disables image reading |
| `AI_MAX_STEPS` | `src/config/env.ts` | Bounded agent loop step cap (default `8`, range `1..12`) |
| `WORKER_POLL_INTERVAL_MS` | `src/config/env.ts` | Queue poll interval (default `1000`, range `100..60000`) |
| `WORKER_LEASE_SECONDS` | `src/config/env.ts` | Visibility lease duration (default `120`, range `15..3600`) |
| `WORKER_CONCURRENCY` | `src/config/env.ts` | Max concurrent worker jobs (default `2`, range `1..20`) |
| `CHAT_DAILY_RUN_LIMIT` | `src/config/env.ts` | Per-user daily `POST /api/chat/messages` quota (default `50`, range `1..1000`) |
| `CHAT_BURST_RUN_LIMIT_PER_MIN` | `src/config/env.ts` | Per-user 1-minute burst quota (default `10`, range `1..120`) |
| `GITHUB_TOKEN` | `src/config/env.ts`, `src/lib/github-issues.ts` | Server-only fine-grained token with `Issues: Read and write` on the bug repository; empty marks new reports `failed` with a configuration message instead of retrying |
| `GITHUB_BUG_REPOSITORY` | `src/config/env.ts`, `src/lib/github-issues.ts` | Target `owner/repo` for bug issues (default `aja-sendiri/artha`) |
| `BUG_REPORT_NOTIFY_EMAIL` | `src/config/env.ts`, `src/jobs/handlers/bug-report-sync.ts` | One or more developer inboxes separated by commas, notified after the GitHub issue is created through `GMAIL_USER`; invalid entries are skipped and empty skips the email |
| `BUG_REPORT_DAILY_LIMIT` | `src/config/env.ts`, `src/modules/bug-reports/bug-reports.service.ts` | Per-user rolling 24-hour bug report cap (`1..100`, default `10`); requests above the cap return `429` |

## Testing Pattern

Tests live in `backend/tests/` and run with `cd backend && bun run test` (`bun test`).

- Inject a repository interface into service functions with the Supabase repository as default parameter (see `ApprovalsRepository` in [approvals.dto.ts](../backend/src/modules/approvals/approvals.dto.ts) and [approvals.test.ts](../backend/tests/modules/approvals.test.ts)).
- Unit-test service transitions, conflict/not-found errors, resource field stripping, and route wiring against fake in-memory repositories without requiring live Supabase credentials.
- Test CLI helpers under `backend/tests/cli/`, durable queue/executor workers under `backend/tests/jobs/`, and agent tools/orchestrator/SSE/evals under `backend/tests/modules/chat/`.

## CLI Commands

Defined in [backend/package.json](../backend/package.json) and [backend/src/cli/index.ts](../backend/src/cli/index.ts): `dev`, `routes:sync`, `make:modules`, `make:migration`, `migrate`, `migrate:status`, `migrate:rollback`, `migrate:fresh`, `seed`, `check:file-size`, `test`, `typecheck`, `build`, `start`, `worker`.
