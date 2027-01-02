# Database & Migrations

Guide for Supabase Postgres schema, migrations, Storage, and Realtime. The SQL files under `backend/src/db/migrations/` are the authoritative schema definition.

## Migration Workflow

Run from `backend/`:

- Create: `bun run make:migration <name> [--create=<table>]`
- Apply pending: `bun run migrate`
- Inspect status: `bun run migrate:status`
- Roll back latest batch(es): `bun run migrate:rollback [--step=<n>]`
- Destructive reset (`public` schema): `bun run migrate:fresh [--force]`

### Format & Rules

Every timestamped migration uses explicit markers:

```sql
-- @up
-- forward SQL

-- @down
-- rollback SQL
```

- Never edit an already-applied migration; create a new timestamped migration for schema changes.
- Keep migrations idempotent where practical (`if not exists`, `drop ... if exists`) and always write the matching `-- @down` rollback section.
- Use `snake_case` for SQL identifiers and plural names for tables.

## Connection Gotcha (CLI)

[backend/src/cli/lib/db.ts](../backend/src/cli/lib/db.ts) connects with Bun `SQL` using `DATABASE_URL` (`prepare: false`, `max: 1`) and acquires a Postgres advisory lock (`748291645`) during migration runs. Use the **Supabase Session pooler URI (port `5432`)** in `backend/.env` rather than a transaction pooler or browser-facing URL.

## Core Schema (`0001_initial_schema.sql`)

[0001_initial_schema.sql](../backend/src/db/migrations/0001_initial_schema.sql) defines 9 core tables:

- `public.profiles` (`notify_in_app` and `notify_email` boolean preferences default to `true`; `telegram_chat_id` and `telegram_link_token` are dropped in `2026-12-23_161417_add_notification_preferences_to_profiles.sql`)
- `public.gmail_connections` (one row per user: Gmail address and AES-256-GCM encrypted refresh token; RLS enabled with no policies, `service_role` only; `2026-12-24_012956_create_gmail_connections.sql`)
- `public.google_calendar_connections`, `public.telegram_connections`, and `public.telegram_link_nonces` (added in [2026-12-31_001500_create_google_calendar_and_telegram_tables.sql](../backend/src/db/migrations/2026-12-31_001500_create_google_calendar_and_telegram_tables.sql); RLS enabled, revoked from `public, anon, authenticated`, granted to `service_role`; migration also extends `action_drafts_action_type_check` with `google_calendar_event_create` and `google_calendar_event_update` while keeping policy tables manual-only)
- `public.oauth_state_nonces` (added in [2026-12-31_094500_create_oauth_state_nonces.sql](../backend/src/db/migrations/2026-12-31_094500_create_oauth_state_nonces.sql); persists hashed consumed OAuth state nonces across restarts and replicas for `gmail`, `google_workspace`, and `google_calendar`; RLS enabled, `service_role` only)
- `job_queue_job_type_check` preservation (added in [2026-12-31_023000_preserve_sync_google_file_and_bug_report_jobs.sql](../backend/src/db/migrations/2026-12-31_023000_preserve_sync_google_file_and_bug_report_jobs.sql); preserves both `sync_google_file` and `bug_report_sync` with safe `-- @down` cleanup)
- `public.workspaces` (added in [2026-12-22_230000_create_workspaces_and_scope_tables.sql](../backend/src/db/migrations/2026-12-22_230000_create_workspaces_and_scope_tables.sql); `owner_id -> auth.users(id)`, partial unique index `uq_workspaces_owner_default` on `(owner_id) where is_default = true`, RLS `owner_id = (select auth.uid())`, granted to `authenticated` and `service_role`; [2026-12-22_233600_add_icon_to_workspaces_and_tighten_rls.sql](../backend/src/db/migrations/2026-12-22_233600_add_icon_to_workspaces_and_tighten_rls.sql) adds `icon text not null default 'store'` constrained by `chk_workspaces_icon` to 12 whitelisted Lucide icon keys, drops `workspaces_delete_own`, and revokes direct `DELETE` from `authenticated` so deletions must go through the backend `service_role` API for default/last-workspace guards and Storage cleanup)
- `public.contacts` (`workspace_id NOT NULL` FK)
- `public.products` (`workspace_id NOT NULL` FK, unique partial index `uq_products_workspace_sku` on `(workspace_id, sku) where sku is not null`)
- `public.documents` (dropped and replaced by `public.context_files` in `2026-12-22_152411_unify_documents_into_context_files.sql`)
- `public.context_files` (`workspace_id NOT NULL` FK `context_files_workspace_id_fkey`, backfilled in `2026-12-22_230000_create_workspaces_and_scope_tables.sql`)
- `public.action_drafts` (`workspace_id NOT NULL` FK, unique constraint `uq_action_drafts_workspace_idempotency` on `(workspace_id, idempotency_key)`, `context_file_id` FK; [2026-12-23_105000_add_approval_notes_and_execution_error.sql](../backend/src/db/migrations/2026-12-23_105000_add_approval_notes_and_execution_error.sql) adds `rejection_reason`, `execution_error`, and `retry_count` with length/non-negative checks)
- `public.transactions` (`workspace_id NOT NULL` FK)
- `public.stock_movements` (`workspace_id NOT NULL` FK)
- `public.notifications` (`workspace_id NOT NULL` FK; `channel` is `in_app`, `email`, or `both` and `telegram_message_id` is renamed to `email_message_id` in `2026-12-22_230521_switch_notifications_channel_to_email.sql`)
- `public.audit_logs` (`workspace_id NOT NULL` FK)
- `public.conversations`, `public.chat_messages` (`uq_chat_messages_workspace_idempotency`), `public.agent_runs` (`uq_agent_runs_workspace_idempotency`), `public.agent_run_events`, `public.tool_calls` (all `workspace_id NOT NULL` FKs; [2026-12-24_213500_add_chat_files_policies_and_modes.sql](../backend/src/db/migrations/2026-12-24_213500_add_chat_files_policies_and_modes.sql) adds `mode` on `conversations`/`agent_runs` plus `public.chat_message_files`, `public.chat_session_policies`, and `public.workspace_action_policies` with owner-scoped RLS and `service_role` grants; [2027-01-02_184500_add_pinned_at_to_conversations.sql](../backend/src/db/migrations/2027-01-02_184500_add_pinned_at_to_conversations.sql) adds `pinned_at timestamptz null` on `public.conversations`, index `idx_conversations_user_ws_pinned_updated` on `(user_id, workspace_id, pinned_at desc nulls last, updated_at desc)`, and replaces `trg_conversations_updated_at` with `public.set_conversations_updated_at()` (`set search_path = ''`, `revoke execute` from `public, anon, authenticated`) so changing only `pinned_at` preserves `updated_at`, restoring `public.set_updated_at()` in `-- @down`; `action_drafts.session_id` references `public.conversations(id) on delete set null` from `2026-12-22_164100_create_job_queue_and_draft_links.sql`)
- `public.job_queue` ([2026-12-27_210000_allow_read_image_jobs.sql](../backend/src/db/migrations/2026-12-27_210000_allow_read_image_jobs.sql) allows `read_image` jobs; [2026-12-30_123900_allow_bug_report_sync_jobs.sql](../backend/src/db/migrations/2026-12-30_123900_allow_bug_report_sync_jobs.sql) adds `bug_report_sync`; nullable `workspace_id` FK with partial index `idx_job_queue_workspace_id`; `2026-12-23_213454_add_progress_and_owner_to_job_queue.sql` adds `user_id` FK to `auth.users`, `ref_id` (draft or agent run id), `progress smallint 0-100` set to `100` on completion, and index `idx_job_queue_workspace_user_created`, with backfill from `payload`; this replaces the separate `background_jobs` table from the ERD; `2026-12-24_005225_allow_send_email_jobs.sql` allows `job_type = 'send_email'`)
- `public.bug_reports` ([2026-12-30_123237_create_bug_reports.sql](../backend/src/db/migrations/2026-12-30_123237_create_bug_reports.sql), [2026-12-30_175508_add_bug_report_details_and_rate_limit.sql](../backend/src/db/migrations/2026-12-30_175508_add_bug_report_details_and_rate_limit.sql), [2026-12-31_120000_create_bug_report_screenshots_bucket.sql](../backend/src/db/migrations/2026-12-31_120000_create_bug_report_screenshots_bucket.sql)): `user_id` FK, `workspace_id` FK nullable (`on delete set null`), unique `code` (`BUG-00001` from `bug_report_code_seq`), `title`, `description`, `category` (`ui`/`chat`/`email`/`sync`/`other`), `page_url`, `user_agent`, `status` (`queued`/`syncing`/`synced`/`failed`), `request_id`, `github_issue_number`, `github_issue_url`, `error_message`, `synced_at`, `retry_count`, screenshot metadata (`screenshot_path`, `screenshot_file_name`, `screenshot_mime_type` PNG/JPG/WebP, `screenshot_file_size` 1..5 MB), timestamps; RLS enabled with `public`/`anon`/`authenticated` revoked and `service_role` granted, indexes `idx_bug_reports_user_created` and unique `idx_bug_reports_user_workspace_request` on `(user_id, workspace_id, request_id)`. The migration also creates the private `bug-report-screenshots` Storage bucket (5 MB limit, PNG/JPG/WebP) accessed only through the backend `service_role`

Additional resources created in `0001_initial_schema.sql`:

- Private Storage bucket: `receipts` (policies revoked by the unify migration; use the `context-files` bucket from `2026-12-21_160500_create_context_files_table.sql`, and delete `receipts` from the Supabase Dashboard because Supabase blocks deleting buckets via SQL).
- Business files live in `public.context_files`; `action_drafts.context_file_id` references it (replacing `document_id`).
- Realtime publication (`supabase_realtime`): `public.notifications` and `public.action_drafts`; later migrations add `public.agent_runs` and `public.agent_run_events`.

## Grants, RLS & Security Definer Rules

- **Grant `service_role` on every new table:** Because the backend API uses `SUPABASE_SERVICE_ROLE_KEY`, add `grant select, insert, update, delete on public.<table> to service_role;` (plus matching `revoke` in `-- @down`), following [2026-12-21_094901_grant_service_role_access.sql](../backend/src/db/migrations/2026-12-21_094901_grant_service_role_access.sql). Without it, backend queries fail with permission errors even when `authenticated` policies exist.
- **Keep RLS enabled on user-owned tables:** Grant minimum required privileges to `authenticated`, enable RLS, and compare ownership with `(select auth.uid()) = user_id` (matching `0001_initial_schema.sql`).
- **Remember service role bypasses RLS:** RLS protects direct client/authenticated access only. Backend services must still scope every query by both `user_id` and verified `workspace_id` explicitly (see [docs/backend.md](backend.md)).
- **Default workspace provisioning:** `handle_new_user()` (updated in [2026-12-22_230000_create_workspaces_and_scope_tables.sql](../backend/src/db/migrations/2026-12-22_230000_create_workspaces_and_scope_tables.sql)) creates one default workspace (`is_default = true`) for every new signup alongside `public.profiles`, matching the backfill for existing accounts and [backend/src/cli/commands/seed.ts](../backend/src/cli/commands/seed.ts).
- **Harden `security definer` functions:** Pin `set search_path = ''`, schema-qualify all references, and explicitly `revoke execute on function ... from public, anon, authenticated;` unless client execution is intentional (matching `set_updated_at()` and `handle_new_user()` in `0001_initial_schema.sql`).
