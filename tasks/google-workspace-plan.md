# Implementation Plan: Google Workspace Integrations (Issue #72)

## Overview

Integrate **Google Drive, Google Sheets, and Google Docs** directly into Artha alongside the existing **Gmail** integration and **Files** (`context_files`) library. Users connect a dedicated `drive.file`-only Google grant, pick specific Drive files via **Google Picker**, browse and re-sync linked files in **Files**, let the AI agent read live contents, and approve direct edits or creations in **Approvals** (`action_drafts`) before any mutation runs on Google.

Primary-source research: [docs/research/google-workspace-integrations.md](../docs/research/google-workspace-integrations.md).

## Locked Architecture Decisions

1. **Core MVP scope:** Google Drive + Sheets + Docs (alongside existing Gmail). Official WhatsApp Cloud API is deferred to post-competition roadmap (Baileys is explicitly excluded due to WhatsApp ToS ban risk, judge smoke-test friction, and Tech League 2026 stability/security rubric).
2. **Access model:** `drive.file` scope + **Google Picker API** (Non-sensitive, no extra CASA review).
3. **OAuth isolation:** Separate `google_workspace_connections` table (`per-user`, AES-256-GCM encrypted, `include_granted_scopes=false`) so Gmail tokens (`gmail.readonly`/`gmail.send`) never reach the browser when opening Picker.
4. **Files integration (Hybrid):** Separate `google_drive_files` table linked to `context_files.id`. Linked Sheets export as `.xlsx` (`source_type: 'xlsx'`); linked Docs export as `text/markdown` (`source_type: 'chat_text'`). Manual sync button plus light background refresh when stale (`> 10` min) on agent read.
5. **Direct editing of original files:** `google_sheet_append_rows`, `google_sheet_update_range`, and `google_doc_edit_text` mutate the user's original Google file (`external_file_id`). `google_sheet_create` and `google_doc_create` run only when the user asks to create a new file. No silent Drive delete action.
6. **Strict HITL (manual only):** All 5 new `action_type` values always land in `pending_review` and are explicitly excluded from `auto`/`allow` auto-approval and `session`/`always` policies.
7. **Write safety:** Sheets default to `valueInputOption=RAW` (formula-injection defense) and `insertDataOption=INSERT_ROWS`, with before/after diff previews in Approvals. Docs edits use `writeControl.requiredRevisionId` optimistic locking.
8. **Revoked/deleted files:** Keep the last local snapshot in `Files` and mark `sync_status` as `access_revoked` or `not_found` (user chooses to re-link or unlink from `Files`).
9. **UI placement:** Rename Settings tab `Email` to `Integrasi` (`tab=integrasi`, keeping `?tab=email` backward-compatible alias) hosting both Gmail and Google Workspace cards; add **"Pilih dari Google Drive"** button directly in **Files**.
10. **HTTP clients:** Direct REST `fetch` + `AbortSignal.timeout` + Zod (0 new npm deps), matching `backend/src/lib/google-oauth.ts` and `gmail-api.ts`.

## Dependency Graph

```text
Migration (google_workspace_connections, google_drive_files, action_drafts CHECK, job_queue CHECK)
  ├── Google OAuth helper refactor (parameterized scopes, include_granted_scopes=false)
  │     ├── Google REST clients (drive, sheets, docs)
  │     │     ├── google-workspace backend module (connect, picker-token, link, sync, unlink)
  │     │     │     └── Frontend Settings (Integrasi tab) + Files Picker & badges
  │     │     └── sync_google_file background job
  │     └── Agent read/draft tools + HITL manual-only guard
  │           └── execute-google-workspace approval handler
  │                 └── Frontend Approvals diff/content previews
  └── Tests, security verification, attribution docs
```

## Task List (Index)

Tasks are tracked in [tasks/google-workspace-todo.md](google-workspace-todo.md):

- **Phase 1 — Foundation (OAuth, DB & REST Clients):** Tasks 1-4 -> Checkpoint 1
- **Phase 2 — Linked Files Slice (API, Sync Job, Files & Settings UI):** Tasks 5-8 -> Checkpoint 2
- **Phase 3 — Agent Tools & Direct Edit HITL Slice (Tools, Worker, Approvals UI):** Tasks 9-12 -> Checkpoint 3
- **Phase 4 — Verification, Docs & Stretch Evaluation:** Tasks 13-14 -> Final Checkpoint

## Risks and Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Gmail token accidentally leaked to browser via Picker | High | Separate `google_workspace_connections` grant with `include_granted_scopes=false`; `POST /picker-token` validates `drive.file`-only scope and never returns `refresh_token` |
| Formula injection on Sheets writes | High | Default `valueInputOption=RAW` and validate cell shapes with Zod before drafting and executing |
| Concurrent edit overwrite on Google Docs / Sheets | Med | Pass `writeControl.requiredRevisionId` for Docs and snapshot `before_values` + staleness check for Sheets range updates |
| `files.export` 10 MB limit exceeded | Med | Enforce 10 MB export limit with fallback to `exportLinks` capped at 15 MB, surfacing an honest error message in `last_sync_error` |
| Prompt injection via untrusted Drive/Sheets/Docs text | High | Wrap all read tool outputs with `wrapUntrustedLevel2Data('google_workspace', ...)` and keep all writes strictly manual `pending_review` |
| Code freeze deadline (`2027-01-06 23:59 WIB`) | High | Keep zero new npm deps; finish Core MVP (Tasks 1-14) before considering stretch integrations (Google Calendar / Telegram Bot or Generic Webhook) |
| Testing-mode 7-day refresh token expiry | Med | Map `invalid_grant` to `needs_reconnect=true` with clear Indonesian reconnect CTA; document in README/proposal |

## Environment & Google Cloud Prerequisites

- **Backend (existing):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_ENCRYPTION_KEY`, `FRONTEND_URL`.
- **Frontend (new, add to `frontend/.env.example`):** `VITE_GOOGLE_PICKER_API_KEY` (HTTP-referrer restricted to Google Picker API only), `VITE_GOOGLE_PROJECT_NUMBER` (numeric project number for `setAppId`).
- **Google Cloud Console:** Enable Google Drive API, Google Sheets API, Google Docs API, and Google Picker API; add authorized redirect URI `<FRONTEND_URL>/settings/integrations/google`.
