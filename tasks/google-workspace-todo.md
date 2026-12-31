# Task List: Google Workspace Integrations (Issue #72)

Plan document: [tasks/google-workspace-plan.md](google-workspace-plan.md)
Branch target: `feat/google-workspace-integrations` (branched from `main`)

---

## Phase 1: Foundation (OAuth, DB & Direct REST Clients)

### Task 1: Add database migration for Google Workspace tables and action types
**Description:** Add a timestamped migration creating `google_workspace_connections` and `google_drive_files` (with RLS/grants for `service_role`), adding the 5 new Google Workspace draft types to `action_drafts` only (keeping `chat_session_policies` and `workspace_action_policies` unchanged as DB-level defense-in-depth), and updating `job_queue_job_type_check` while preserving all 6 existing job types plus `sync_google_file` and partial unique index `idx_job_queue_active_sync_google_file`.

**Acceptance criteria:**
- [ ] `-- @up` and `-- @down` markers cleanly create and revert both tables, indexes, unique constraints, `action_drafts` CHECK, and `job_queue_job_type_check` (preserving all 6 existing job types).
- [ ] Both tables grant `select, insert, update, delete` to `service_role` (and revoke in `-- @down`).
- [ ] `chat_session_policies` and `workspace_action_policies` CHECK constraints remain unchanged.
- [ ] No explanatory SQL comments inside the migration file.

**Verification:**
- [ ] SQL syntax reviewed and applied cleanly to Supabase via MCP or migration runner.
- [ ] `cd backend && bun run typecheck` passes.

**Dependencies:** None

**Files likely touched:**
- `backend/src/db/migrations/<timestamp>_create_google_workspace_tables.sql`
- `backend/src/modules/approvals/approvals.dto.ts`

**Estimated scope:** Small (2 files)

---

### Task 2: Parameterize Google OAuth helper for isolated `drive.file` grants
**Description:** Extend `backend/src/lib/google-oauth.ts` with parameterized helpers (`buildGoogleAuthUrlWithOptions`, `exchangeGoogleCodeWithOptions`) supporting custom `redirectUri`, `scopes`, `includeGrantedScopes` (`false` for Workspace), and `requiredScope`, while preserving all existing Gmail functions untouched in behavior.

**Acceptance criteria:**
- [ ] Existing Gmail OAuth tests pass with zero behavior change.
- [ ] Workspace auth URL always sets `include_granted_scopes=false`, `access_type=offline`, and requests only `openid email https://www.googleapis.com/auth/drive.file`.
- [ ] Helper rejects Workspace token exchanges that carry unexpected sensitive/restricted Gmail scopes when issuing a Picker token.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/lib/google-oauth.test.ts`
- [ ] Typecheck passes: `cd backend && bun run typecheck`

**Dependencies:** None

**Files likely touched:**
- `backend/src/lib/google-oauth.ts`
- `backend/tests/lib/google-oauth.test.ts`

**Estimated scope:** Small (2 files)

---

### Task 3: Add direct REST clients for Google Drive, Sheets, and Docs
**Description:** Implement lightweight, Zod-validated `fetch` REST clients (zero new npm dependencies, `AbortSignal.timeout(30_000)`, consistent 401/403/404 error mapping) for Drive metadata/export/download, Sheets read/create/append/update (`RAW` default), and Docs get/create/batchUpdate (`requiredRevisionId` support).

**Acceptance criteria:**
- [ ] `google-drive-api.ts` supports metadata lookup, `files.export` (10 MB limit + `exportLinks` fallback capped at 15 MB), and binary download.
- [ ] `google-sheets-api.ts` defaults to `valueInputOption=RAW` and `insertDataOption=INSERT_ROWS`, rejecting malformed cell ranges.
- [ ] `google-docs-api.ts` converts structural document JSON to clean plain text/markdown and passes `writeControl.requiredRevisionId` when provided.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/lib/google-workspace-apis.test.ts`
- [ ] Typecheck passes: `cd backend && bun run typecheck`

**Dependencies:** Task 2

**Files likely touched:**
- `backend/src/lib/google-drive-api.ts`
- `backend/src/lib/google-sheets-api.ts`
- `backend/src/lib/google-docs-api.ts`
- `backend/tests/lib/google-workspace-apis.test.ts`

**Estimated scope:** Medium (4 files)

---

### Task 4: Build `google-workspace` backend module and register routes
**Description:** Create the modular `google-workspace` backend module (following the repo 6-file layout + `repository.ts`) providing OAuth connect/disconnect/settings, `POST /picker-token` (ephemeral `drive.file`-only access token), and linked file CRUD (`GET /files`, `POST /files/link`, `POST /files/:id/sync`, `DELETE /files/:id`), registered in `backend/src/routes/index.ts`.

**Acceptance criteria:**
- [ ] `POST /picker-token` returns only a short-lived `drive.file` access token and never returns `refresh_token` or Gmail tokens.
- [ ] Every query filters explicitly by `user_id` (and `workspace_id` for file routes).
- [ ] Unlinking a file (`DELETE /files/:id`) removes only the Artha link and never deletes the file from Google Drive.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/modules/google-workspace.test.ts`
- [ ] Typecheck & build pass: `cd backend && bun run typecheck && bun run build`

**Dependencies:** Tasks 1, 2, 3

**Files likely touched:**
- `backend/src/modules/google-workspace/*.ts` (split cleanly, each `<= 350` lines)
- `backend/src/routes/index.ts`
- `backend/tests/modules/google-workspace.test.ts`

**Estimated scope:** Medium (modular split)

---

## Checkpoint 1: Foundation
- [ ] `cd backend && bun run test && bun run typecheck && bun run build` passes
- [ ] `check:file-size` reports 0 errors
- [ ] Review OAuth isolation and Picker token boundaries before wiring worker/UI

---

## Phase 2: Linked Files Slice (Sync Worker, Settings & Files UI)

### Task 5: Add `sync_google_file` background worker job
**Description:** Register `sync_google_file` in the Postgres job queue, `background-jobs.service.ts` Zod enum, and worker runner. The handler exports Google Sheets to `.xlsx` and Google Docs to `text/markdown` via `parseContextLocally({ sourceType: 'chat_text', ... })`, **updates** the existing linked `context_file_id` snapshot in place (avoiding duplicate rows in `Files` on re-sync), and handles `403`/`404` by preserving the last local snapshot and updating `sync_status` to `access_revoked` or `not_found`.

**Acceptance criteria:**
- [ ] Idempotent queueing avoids duplicate active sync jobs for the same linked file.
- [ ] Re-syncing an edited Sheet/Doc updates its existing `context_files` snapshot instead of creating duplicate rows.
- [ ] `403`/`404` from Google never deletes the existing `context_files` snapshot.
- [ ] Records `last_synced_at`, `remote_modified_at`, and sanitized `last_sync_error`.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/jobs/sync-google-file.test.ts`
- [ ] Build passes: `cd backend && bun run build`

**Dependencies:** Tasks 3, 4

**Files likely touched:**
- `backend/src/jobs/job-queue.dto.ts`
- `backend/src/jobs/postgres-job-queue.ts`
- `backend/src/jobs/handlers/sync-google-file.ts`
- `backend/src/jobs/worker.ts`
- `backend/src/modules/background-jobs/background-jobs.service.ts`
- `backend/src/modules/contexts/contexts.repository.ts`
- `backend/tests/jobs/sync-google-file.test.ts`

**Estimated scope:** Medium (5 files)

---

### Task 6: Add `Integrasi` tab in Settings and Google Workspace OAuth callback page
**Description:** Rename the Settings `Email` tab label to `Integrasi` (`tab=integrasi`, preserving `?tab=email` fallback), mount both the existing Gmail card and a new Google Workspace connection card (connect/disconnect, target workspace selector, reconnect alert), and add `/settings/integrations/google` OAuth callback route.

**Acceptance criteria:**
- [ ] Existing `?tab=email` links still open the Integrations tab cleanly.
- [ ] Google Workspace card uses data-only skeleton loading, `<FieldLabel required>`, and WCAG AA contrast in light and dark modes.
- [ ] `frontend/.env.example` documents `VITE_GOOGLE_PICKER_API_KEY` and `VITE_GOOGLE_PROJECT_NUMBER`.

**Verification:**
- [ ] Tests pass: `cd frontend && bun run test`
- [ ] Lint & build pass: `cd frontend && bun run lint && bun run build`

**Dependencies:** Task 4

**Files likely touched:**
- `frontend/src/features/settings/pages/settings.page.tsx`
- `frontend/src/features/settings/pages/gmail-callback.page.tsx`
- `frontend/src/features/settings/components/google-workspace-settings-section.tsx`
- `frontend/src/features/settings/pages/google-workspace-callback.page.tsx`
- `frontend/src/routes/index.tsx`
- `frontend/.env.example`

**Estimated scope:** Medium (5 files)

---

### Task 7: Add Google Picker API client and **"Pilih dari Google Drive"** button in Files
**Description:** Build a lightweight loader hook for Google Picker (`https://apis.google.com/js/api.js`) that fetches an ephemeral `drive.file` access token from `POST /api/google-workspace/picker-token` (stored in React memory only, never `localStorage`), filters Sheets/Docs (and folders), and calls `POST /api/google-workspace/files/link`.

**Acceptance criteria:**
- [ ] Access token lives strictly in memory during Picker interaction and is cleared on close/unmount.
- [ ] Shows clear Indonesian prompt to connect Google Workspace in `Pengaturan -> Integrasi` if not connected or `needs_reconnect`.
- [ ] Shows loading state and toast confirmation when files are linked and queued for sync.

**Verification:**
- [ ] Tests pass: `cd frontend && bun test tests/files.test.ts`
- [ ] Lint & build pass: `cd frontend && bun run lint && bun run build`

**Dependencies:** Tasks 4, 6

**Files likely touched:**
- `frontend/src/features/files/api/googleWorkspaceFiles.ts`
- `frontend/src/features/files/hooks/useGoogleDrivePicker.ts`
- `frontend/src/features/files/components/files-toolbar.tsx`
- `frontend/src/features/files/pages/files.page.tsx`

**Estimated scope:** Medium (4 files)

---

### Task 8: Show Drive/Sheets/Docs source icons, sync badges, and manual Sync in Files
**Description:** Enrich `Files` rows (desktop and mobile) with Google Drive/Sheets/Docs source icons, sync status badges (`Tersinkron`, `Menyinkronkan`, `Akses dicabut`, `Tidak ditemukan`, `Gagal sinkron`), manual **Sinkronkan** button, **Buka di Google** link, and **Pilih ulang** / **Hapus dari Files** actions.

**Acceptance criteria:**
- [ ] Revoked/not-found files stay visible with their last snapshot and clear badge + re-link action.
- [ ] Desktop and mobile rows keep `>= 44px` tap targets and semantic light/dark tokens.
- [ ] Works seamlessly alongside local uploaded files and Gmail attachments.

**Verification:**
- [ ] Tests pass: `cd frontend && bun test tests/files.test.ts`
- [ ] Lint & build pass: `cd frontend && bun run lint && bun run build`

**Dependencies:** Tasks 5, 7

**Files likely touched:**
- `frontend/src/features/files/components/file-source-icon.tsx`
- `frontend/src/features/files/components/files-list.tsx`
- `frontend/src/features/files/components/file-row-mobile.tsx`
- `frontend/src/features/files/hooks/useFilesFeed.ts`
- `frontend/tests/files.test.ts`

**Estimated scope:** Medium (5 files)

---

## Checkpoint 2: Linked Files Slice
- [ ] Full backend & frontend tests/lint/build pass
- [ ] Manual check: connect Google Workspace, pick a real synthetic Sheet & Doc via Picker, verify `.xlsx` / `.md` snapshot appears in Files, click Sinkronkan

---

## Phase 3: Agent Tools & Direct Edit HITL Slice

### Task 9: Implement read-only Google Workspace agent tools with stale auto-refresh
**Description:** Create `google-workspace-tools.ts` with `list_linked_google_files`, `read_google_sheet`, and `read_google_doc`. Read tools hit live Google APIs, wrap every result in `wrapUntrustedLevel2Data('google_workspace', ...)`, and enqueue a background `sync_google_file` if the linked snapshot is older than 10 minutes.

**Acceptance criteria:**
- [ ] All read outputs are wrapped as untrusted level-2 data and capped by output char limits.
- [ ] Reads verify `user_id` + `workspace_id` ownership on `google_drive_files`.
- [ ] Stale `> 10` min files enqueue refresh non-blockingly without delaying chat responses.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/modules/chat/google-workspace-tools.test.ts`
- [ ] Typecheck passes: `cd backend && bun run typecheck`

**Dependencies:** Tasks 3, 5

**Files likely touched:**
- `backend/src/modules/chat/tools/google-workspace-tools.ts`
- `backend/src/modules/chat/agent/run-orchestrator.helpers.ts`
- `backend/tests/modules/chat/google-workspace-tools.test.ts`

**Estimated scope:** Small-Medium (3 files)

---

### Task 10: Implement 5 HITL draft tools and enforce manual-only approval guard
**Description:** Add `draft_google_sheet_create`, `draft_google_sheet_append_rows`, `draft_google_sheet_update_range` (with `before_values`/`after_values` diff), `draft_google_doc_create`, and `draft_google_doc_edit_text` (with `revision_id`), enforce manual-only guard in `draft-tool.ts` AND `approvals.service.ts` (note: `chat-policies.service.ts` does not exist), and update exhaustive backend `ApprovalActionType` maps (`approvals.request.ts`, `approvals.resource.ts`, `dashboard.schemas.ts`, `dashboard.service.ts`).

**Acceptance criteria:**
- [ ] Even when chat mode is `auto` or `allow`, every Google Workspace draft stays `pending_review`.
- [ ] Attempting to store `permission_scope = 'session' | 'always'` in `approvals.service.ts` for any of the 5 action types is rejected with `400`.
- [ ] Sheets update drafts capture current `before_values` so Approvals shows an accurate diff.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/modules/chat/google-workspace-drafts.test.ts`
- [ ] Typecheck passes: `cd backend && bun run typecheck`

**Dependencies:** Task 9

**Files likely touched:**
- `backend/src/modules/chat/tools/google-workspace-draft-tools.ts`
- `backend/src/modules/chat/tools/draft-tool.ts`
- `backend/src/modules/approvals/approvals.service.ts`
- `backend/src/modules/approvals/approvals.request.ts`
- `backend/src/modules/approvals/approvals.resource.ts`
- `backend/src/modules/dashboard/dashboard.schemas.ts`
- `backend/src/modules/dashboard/dashboard.service.ts`
- `backend/src/modules/chat/agent/prompts.ts`
- `backend/tests/modules/chat/google-workspace-drafts.test.ts`

**Estimated scope:** Medium (5 files)

---

### Task 11: Add `execute-google-workspace.ts` approval execution handler
**Description:** Handle approved executions for all 5 Google Workspace `action_type` values inside the worker (`execute-approval.ts`), mutating the user's original Sheet/Doc directly (or creating a new file when requested), writing audit logs, creating `google_drive_files` rows for newly created files, and queueing `sync_google_file` after success.

**Acceptance criteria:**
- [ ] `google_sheet_append_rows` and `google_sheet_update_range` execute with `valueInputOption=RAW` and target the original `external_file_id`.
- [ ] `google_doc_edit_text` sends `writeControl.requiredRevisionId` and maps revision conflicts (`400`/`409`) to a clear retryable/failed message.
- [ ] Newly created Sheets/Docs are automatically linked in `google_drive_files` and queued for snapshot sync.

**Verification:**
- [ ] Tests pass: `cd backend && bun test tests/jobs/execute-google-workspace.test.ts`
- [ ] Build passes: `cd backend && bun run build`

**Dependencies:** Tasks 3, 5, 10

**Files likely touched:**
- `backend/src/jobs/handlers/execute-google-workspace.ts`
- `backend/src/jobs/handlers/execute-approval.ts`
- `backend/tests/jobs/execute-google-workspace.test.ts`

**Estimated scope:** Small-Medium (3 files)

---

### Task 12: Add Approvals labels and Sheets/Docs diff previews
**Description:** Add Bahasa Indonesia labels for the 5 new `action_type` values in `approvals` and render clear payload previews in `approval-payload-preview.tsx` (tabular before/after cell diff with `RAW` badge for Sheets; structured text/title preview for Docs) while blocking `session`/`always` permission selectors for these types.

**Acceptance criteria:**
- [ ] All 5 action types display crisp Bahasa Indonesia titles, badges, and target file links.
- [ ] Sheets update previews clearly highlight old vs new cell values and note `RAW` safe mode.
- [ ] `Izinkan selalu` / `Izinkan sesi ini` options are hidden for all Google Workspace actions.

**Verification:**
- [ ] Tests pass: `cd frontend && bun test tests/approval-edit.test.ts`
- [ ] Lint & build pass: `cd frontend && bun run lint && bun run build`

**Dependencies:** Tasks 10, 11

**Files likely touched:**
- `frontend/src/features/approvals/types/schema.ts`
- `frontend/src/features/approvals/hooks/approvals-url-state.ts`
- `frontend/src/features/approvals/components/approval-toolbar.tsx`
- `frontend/src/features/approvals/utils/approval-formatters.ts`
- `frontend/src/features/approvals/utils/approval-edit.ts`
- `frontend/src/features/approvals/utils/approval-detail-helpers.ts`
- `frontend/src/features/approvals/components/approval-payload-preview.tsx`
- `frontend/src/features/approvals/components/approval-detail-sheet.tsx`
- `frontend/src/features/approvals/components/approval-card-shared.tsx`
- `frontend/src/features/chat/utils/chat-part-mapper.ts`
- `frontend/src/features/dashboard/utils/dashboard-formatters.ts`
- `frontend/tests/approval-google-workspace.test.ts`

**Estimated scope:** Medium (5 files)

---

## Checkpoint 3: Agent & Direct Edit HITL Slice
- [ ] End-to-end test in `manual` and `auto` modes: agent reads live Sheet, proposes row append / cell update, waits in `pending_review`, executes directly on the original Google Sheet after approval, then re-syncs snapshot in `Files`
- [ ] End-to-end test on Docs: agent reads Doc, proposes edit with `revision_id`, executes cleanly on original Google Doc

---

## Phase 4: Verification, Docs & Stretch Evaluation

### Task 13: Full test suite, security checks, and file-size audit
**Description:** Run full backend and frontend verification suites, check that no tokens leak in API resources/logs, confirm all modified files respect the 350/500 line caps, and ensure zero comments or em dashes crept into new code.

**Acceptance criteria:**
- [ ] `cd backend && bun run test && bun run typecheck && bun run build` passes with 0 errors.
- [ ] `cd frontend && bun run test && bun run lint && bun run build` passes with 0 warnings/errors.
- [ ] `check:file-size` reports 0 errors.

**Verification:**
- [ ] Automated CI-equivalent commands recorded.

**Dependencies:** Tasks 1-12

**Files likely touched:**
- Any small fixups found during verification

**Estimated scope:** Small

---

### Task 14: Update competition attribution and documentation
**Description:** Update `docs/competition.md` (AI declaration, API attribution, and WhatsApp Business Cloud API post-competition roadmap note), `docs/domain.md` (5 new `action_type` rules), and `backend/README.md` / `frontend/README.md` env setup notes.

**Acceptance criteria:**
- [ ] Relative markdown links verified, no secrets or restricted strings added.
- [ ] Bahasa Indonesia rules respected in `docs/competition.md`.

**Verification:**
- [ ] Link and hygiene checks pass.

**Dependencies:** Task 13

**Files likely touched:**
- `docs/competition.md`
- `docs/domain.md`
- `backend/.env.example`

**Estimated scope:** Small (3 files)

---

## Final Checkpoint
- [ ] All acceptance criteria across Tasks 1-14 met
- [ ] Core MVP ready for PR & demo before `2027-01-06 23:59 WIB`
- [ ] Decide if time remains for stretch integration (Google Calendar or Telegram Bot / Generic Webhook)
