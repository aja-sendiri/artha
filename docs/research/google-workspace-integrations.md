# Google Workspace Integrations Research (2026-12-29)

Scope: Primary-source technical research supporting Artha Issue #72 ("Integrations: Google Workspace - Google Sheets, Docs, Drive, Gmail, etc. with user consent/confirmation, alongside the Files feature"). All repository facts were verified directly against the live workspace on `2026-12-29`, and external API/policy claims were checked against official Google documentation, npm, and GitHub sources.

Items marked `[verify in console]` or `[unverified]` depend on project-specific Google Cloud settings or third-party vendor quotes and should be confirmed before production rollout.

---

## 1. Executive Summary & Recommended Architecture

With the Tech League 2026 code freeze set for **`2027-01-06 23:59 WIB`** (only ~8 days from `2026-12-29`; see [docs/competition.md](../competition.md)), attempting full Google OAuth verification, CASA Tier 2/AL1 auditing, or a broad multi-product Workspace rewrite before freeze is not feasible.

### Recommended Architecture for Artha

1. **Use `drive.file` + Google Picker API (never full `drive` or `drive.readonly`).**
   - `https://www.googleapis.com/auth/drive.file` is **non-sensitive**, avoids CASA security assessments on its own, and authorizes per-file read/write/export access through Drive API v3, Sheets API v4, and Docs API v1 for files created by Artha or explicitly selected by the user via the Google Picker.
2. **Use direct `fetch` REST calls in Bun/Hono (zero new npm dependencies).**
   - Matches Artha's existing `backend/src/lib/google-oauth.ts` and `backend/src/lib/gmail-api.ts` pattern. Avoids pulling in the monolithic `googleapis` package (~200 MB unpacked) and avoids adding external runtime dependencies or MCP subprocesses before code freeze.
3. **Separate the Drive/Sheets/Docs OAuth grant from the Gmail grant.**
   - Artha's existing Gmail integration already requests `gmail.readonly` (Restricted) and `gmail.send` (Sensitive). Google OAuth 2.0 does not support downscoping a refresh token during a `refresh_token` grant. Because the client-side Google Picker requires an access token in the browser, keeping a **separate `drive.file`-only OAuth connection** guarantees that no access token carrying `gmail.readonly` or `gmail.send` ever leaves the backend.
4. **Reuse `context_files` for imported Google files (zero schema change to `source_type`).**
   - Export Google Sheets as `.xlsx` (or CSV for single-sheet snapshots) into `source_type = 'xlsx'` (`exceljs` + `loadSafeZip`), and export Google Docs as `text/markdown` or `text/plain` into `source_type = 'chat_text'` (or `application/pdf` into `source_type = 'pdf'` via `unpdf`).
5. **Gate every Google Workspace write/create/send behind HITL `action_drafts` (never auto-approve).**
   - For Google Sheets writes, default to `valueInputOption=RAW` (unless formulas are explicitly reviewed and approved) to prevent formula injection, use `insertDataOption=INSERT_ROWS` on appends, and store pre-write snapshots/revision IDs (`writeControl.requiredRevisionId` for Docs) for staleness detection. Never implement silent or automated deletion of user Drive files.
6. **Handle the competition OAuth status explicitly.**
   - Moving the Google Cloud OAuth consent screen to **In Production (Unverified)** avoids the 7-day refresh token expiration enforced in **Testing** mode (while staying within the 100-user cap for unverified external apps with sensitive/restricted scopes, and showing the "Google hasn't verified this app" warning). Regenerate any refresh tokens created while in Testing mode after switching status.

---

## 2. Current Codebase Reuse Analysis

Artha already ships the core building blocks required for Google Workspace integration.

| Layer | Existing File(s) | Current Behavior & Patterns | Reuse / Gaps for Workspace Integration |
| :--- | :--- | :--- | :--- |
| **OAuth & Token Refresh** | [backend/src/lib/google-oauth.ts](../../backend/src/lib/google-oauth.ts) | Direct `fetch` to `oauth2.googleapis.com/token` and `/revoke`; `access_type=offline`, `prompt=consent select_account`; Zod-validated responses; maps `invalid_grant` to `GmailReconnectError`; sends mail via `gmail.googleapis.com/gmail/v1/users/me/messages/send`. | Reusable `postForm`, `refreshAccessToken`, `revokeGoogleToken`, and Zod patterns. **Gaps:** `buildGoogleAuthUrl()` hardcodes `openid email gmail.send gmail.readonly` without `include_granted_scopes=true`; `redirectUri()` hardcodes `/settings/gmail`; `exchangeGoogleCode()` rejects any grant missing `gmail.send`. Needs a parameterized OAuth helper (or separate Workspace helper) so `drive.file` stays isolated. |
| **REST API Client Pattern** | [backend/src/lib/gmail-api.ts](../../backend/src/lib/gmail-api.ts) | Bounded `AbortSignal.timeout(15_000)`, Zod response schemas, explicit `401` and `403` (`insufficientPermissions` / `ACCESS_TOKEN_SCOPE_INSUFFICIENT`) reconnect handling, HTML stripping, capped body/snippet/header sizes. | Mirror this exact client design for `drive-api.ts`, `sheets-api.ts`, and `docs-api.ts`. |
| **Secrets & Encryption** | [backend/src/lib/crypto.ts](../../backend/src/lib/crypto.ts), [backend/src/config/env.ts](../../backend/src/config/env.ts) | AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>`) using 32-byte `APP_ENCRYPTION_KEY`; `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` already loaded in `env.ts`. | Reuse `encryptSecret` / `decryptSecret` directly for Workspace refresh tokens and OAuth `state` payloads. Google Picker additionally needs a public `GOOGLE_PICKER_API_KEY` (restricted by HTTP referrer) and numeric `GOOGLE_CLOUD_PROJECT_NUMBER` (`appId`). |
| **Connection Storage & Sync** | [backend/src/db/migrations/2026-12-24_012956_create_gmail_connections.sql](../../backend/src/db/migrations/2026-12-24_012956_create_gmail_connections.sql), [2026-12-25_014600_add_gmail_inbox_sync.sql](../../backend/src/db/migrations/2026-12-25_014600_add_gmail_inbox_sync.sql), [backend/src/modules/gmail/gmail.service.ts](../../backend/src/modules/gmail/gmail.service.ts), [gmail.dto.ts](../../backend/src/modules/gmail/gmail.dto.ts), [gmail.resource.ts](../../backend/src/modules/gmail/gmail.resource.ts) | `gmail_connections` is **per-user** (`user_id` PK) with RLS enabled, all access revoked from `public, anon, authenticated`, and `service_role` only. `refresh_token_encrypted` is stripped by `gmail.resource.ts`. `gmail.service.ts` signs 10-minute encrypted `state` tokens bound to `user_id`, records audit logs (`gmail_connected`, `gmail_disconnected`), and handles `attachment_workspace_id` ownership checks. | Follow the same `service_role`-only, RLS-enabled table design, resource stripping, encrypted state verification, and audit logging. Prefer a dedicated table (e.g., `google_workspace_connections`) plus a metadata table (e.g., `google_workspace_files` linking `drive_file_id`, `mime_type`, `revision_id`/`modified_time`, `context_file_id`, `workspace_id`, `user_id`). Note: check `job_queue_job_type_check` before adding new background sync job types. |
| **Files Pipeline & Parsers** | [backend/src/db/migrations/2026-12-21_160500_create_context_files_table.sql](../../backend/src/db/migrations/2026-12-21_160500_create_context_files_table.sql), [2026-12-25_014700_add_context_files_scope.sql](../../backend/src/db/migrations/2026-12-25_014700_add_context_files_scope.sql), [backend/src/modules/contexts/contexts.parser.ts](../../backend/src/modules/contexts/contexts.parser.ts), [contexts.service.ts](../../backend/src/modules/contexts/contexts.service.ts), [contexts.request.ts](../../backend/src/modules/contexts/contexts.request.ts), [backend/src/jobs/handlers/sync-gmail.ts](../../backend/src/jobs/handlers/sync-gmail.ts) | `context_files.source_type` allows `('xlsx', 'pdf', 'image', 'zip', 'chat_text')`, scoped to `('library', 'chat')`, capped at `MAX_UPLOAD_BYTES = 15 MB`. `contexts.parser.ts` parses `.xlsx` (`exceljs` + `loadSafeZip`), `.csv`, `.pdf` (`unpdf`), `.zip` (`jszip`), and `chat_text` (4,000-char preview). `sync-gmail.ts` already defines `createContextAttachmentExtractor()` with SHA-256 deduplication and storage rollback on DB failure. | Reuse `createContextAttachmentExtractor()` pattern to import exported Drive files into `context_files`. **Important:** `contexts.parser.ts` does **not** parse `.docx`, so Google Docs should be exported as `text/markdown` / `text/plain` (`chat_text`) or `application/pdf` (`pdf`). Also note `MAX_TEXT_PREVIEW = 4000` in `contexts.parser.ts`, whereas `file-context.tool.ts` reads up to `MAX_TEXT_READ_BYTES = 16_384` directly from Storage for `.txt/.md/.csv/.log` files. |
| **Agent Tools & Prompt-Injection Wrapping** | [backend/src/modules/chat/tools/read-tools.ts](../../backend/src/modules/chat/tools/read-tools.ts), [gmail-tools.ts](../../backend/src/modules/chat/tools/gmail-tools.ts), [file-context.tool.ts](../../backend/src/modules/chat/tools/file-context.tool.ts), [backend/src/modules/chat/agent/run-orchestrator.helpers.ts](../../backend/src/modules/chat/agent/run-orchestrator.helpers.ts) | Tools are wired in `run-orchestrator.helpers.ts` with `wrapToolForObservability()`. External/DB payloads are wrapped via `wrapUntrustedLevel2Data(source, data, maxChars)` which escapes `<untrusted_data` tags and outputs `<untrusted_data level="2" source="...">`. `gmail-tools.ts` reads synced DB messages with lazy background refresh (`SYNC_STALE_MS = 10 min`). | Add Workspace read tools following `gmail-tools.ts` and `file-context.tool.ts`, wrapping all Drive/Docs/Sheets content with `wrapUntrustedLevel2Data()` (e.g., `source="google_sheets"`, `source="google_docs"`). |
| **HITL Approvals & Policies** | [backend/src/modules/approvals/approvals.request.ts](../../backend/src/modules/approvals/approvals.request.ts), [backend/src/modules/chat/tools/draft-tool.ts](../../backend/src/modules/chat/tools/draft-tool.ts), [backend/src/modules/chat/chat-policies.dto.ts](../../backend/src/modules/chat/chat-policies.dto.ts), [backend/src/jobs/handlers/execute-approval.ts](../../backend/src/jobs/handlers/execute-approval.ts), [execute-draft-actions.ts](../../backend/src/jobs/handlers/execute-draft-actions.ts), [send-email.ts](../../backend/src/jobs/handlers/send-email.ts), [2026-12-24_213500_add_chat_files_policies_and_modes.sql](../../backend/src/db/migrations/2026-12-24_213500_add_chat_files_policies_and_modes.sql) | `action_drafts` enforces `action_type` check constraint: `('record_purchase', 'record_sale', 'stock_adjustment', 'purchase_order_draft', 'invoice_draft', 'followup_message')`. Same check constraint exists on `chat_session_policies` and `workspace_action_policies`. `draft-tool.ts` supports idempotency (`${runId}:${toolCallId}`), duplicate detection, and `plan | manual | auto | allow` modes. | **Critical guardrail:** New external write `action_type` values require a migration updating all three `CHECK` constraints, plus new executor branches in `execute-approval.ts`. In `draft-tool.ts`, explicitly exempt external Google Workspace write actions from `mode === 'allow'` / `mode === 'auto'` auto-approval unless the team deliberately opts into session-scoped consent later. |
| **Frontend Settings & Files UI** | `frontend/src/features/settings/components/gmail-settings-section.tsx`, `gmail-inbox-section.tsx`, `frontend/src/features/files/` | Existing Gmail connect/disconnect/settings/sync UI pattern and Files feature library under `/files`. | Reuse the Settings card pattern for Google Workspace connection status and add a "Pilih dari Google Drive" button inside `Files` / Settings that launches Google Picker with a `drive.file`-only access token. |

---

## 3. OAuth 2.0 Lifecycle, Scope Classification & Verification Matrix

### OAuth 2.0 Mechanics & Token Expiration

Per Google's OAuth 2.0 documentation (`web-server` flow):

- **Incremental Authorization (`include_granted_scopes=true`):** Lets an app request additional scopes only when a user enables a new feature, combining new scopes with previously granted ones into the resulting token.
  - **Trade-off for Artha:** Use `include_granted_scopes=false` for the Drive/Sheets/Docs Picker connection so it does **not** merge previously granted `gmail.readonly`/`gmail.send` scopes into the token used for Google Picker.
- **Offline Access (`access_type=offline`) & Consent (`prompt=consent`):** Required to obtain a `refresh_token`. Google returns `refresh_token` reliably when `prompt=consent` is included; omitting it on repeat grants may return only an access token.
- **Refresh Token Expiration Conditions (all return HTTP `400` with `{"error": "invalid_grant"}`):**
  1. **Testing publishing status (7 days):** Any External app in `Testing` status requesting scopes beyond `openid`, `email`, and `profile` has its refresh tokens automatically expired **7 days** after issuance.
  2. **Inactivity (6 months):** Refresh tokens unused for 6 consecutive months expire.
  3. **Token cap per user/client (100 live tokens):** Google limits each Google Account to **100 live refresh tokens per OAuth 2.0 client ID**; issuing a 101st silently invalidates the oldest token.
  4. **Manual revocation or password change:** User revoking access in Google Account settings, or changing their Google password when Gmail scopes are included.
- **User Cap in Testing vs Production (Unverified):**
  - **Testing mode:** Hard cap of **100 manually listed test users** on the OAuth consent screen.
  - **In Production (Unverified):** Removes the 7-day token expiry (tokens issued *before* switching to Production must be re-consented to lose the 7-day expiry), displays the **"Google hasn't verified this app"** warning screen, and enforces a **100-user lifetime cap** for external users on sensitive/restricted scopes.
  - **Internal user type:** Bypasses public verification and the 7-day limit, but restricts login strictly to one Google Workspace organization (unusable for general SMBs or judges on personal `@gmail.com` accounts).
- **Revocation:** POST to `https://oauth2.googleapis.com/revoke` with `token=<refresh_token>` (already implemented in `revokeGoogleToken()` in `google-oauth.ts`).

### Scope & Verification Matrix

| Service | OAuth Scope URI | Classification | Capabilities | Verification / CASA Impact |
| :--- | :--- | :--- | :--- | :--- |
| **Google Drive** | `https://www.googleapis.com/auth/drive.file` | **Non-sensitive** (Recommended) | Read, write, create, export, and delete *only* files created by the app or explicitly selected by the user (e.g., via Google Picker). Also works with Sheets API v4 & Docs API v1 on those files. | Basic OAuth consent / brand verification only (~2-3 business days). **No CASA security assessment required.** |
| **Google Drive** | `https://www.googleapis.com/auth/drive.readonly` | **Restricted** | Read and download *all* files in the user's Drive. | Restricted Scope verification + annual **CASA Tier 2 / AL1** third-party assessment if data touches backend servers (~6 weeks est., recurring lab fees). |
| **Google Drive** | `https://www.googleapis.com/auth/drive` | **Restricted** | Full read, write, create, share, and delete across *all* Drive files. | Same as above; Google rejects verification if `drive.file` suffices. |
| **Google Sheets** | `https://www.googleapis.com/auth/spreadsheets.readonly` | **Sensitive** | Read *all* spreadsheets in the user's Drive. | Sensitive Scope verification (~10 business days, privacy policy + demo video). No CASA. |
| **Google Sheets** | `https://www.googleapis.com/auth/spreadsheets` | **Sensitive** | Read, write, create, and delete *all* spreadsheets in the user's Drive. | Sensitive Scope verification (~10 business days). **Prefer `drive.file` + Picker** when per-file access suffices. |
| **Google Docs** | `https://www.googleapis.com/auth/documents.readonly` | **Sensitive** | Read *all* Google Docs in the user's Drive. | Sensitive Scope verification (~10 business days). No CASA. |
| **Google Docs** | `https://www.googleapis.com/auth/documents` | **Sensitive** | Read, write, create, and delete *all* Google Docs in the user's Drive. | Sensitive Scope verification (~10 business days). **Prefer `drive.file` + Picker**. |
| **Gmail** *(existing in Artha)* | `https://www.googleapis.com/auth/gmail.send` | **Sensitive** | Send email on the user's behalf (no inbox read/modify). | Sensitive Scope verification (~10 business days). No CASA. |
| **Gmail** *(existing in Artha)* | `https://www.googleapis.com/auth/gmail.labels` | **Non-sensitive** | Manage labels only (no message body access). | Basic verification only. |
| **Gmail** *(existing in Artha)* | `https://www.googleapis.com/auth/gmail.readonly` | **Restricted** | Read all messages, bodies, attachments, metadata, and settings. | **Already triggers Restricted Scope + Limited Use + annual CASA Tier 2 / AL1** when processed/stored on Artha's backend! |
| **Gmail** | `https://www.googleapis.com/auth/gmail.modify` | **Restricted** | Read, compose, send, label, and trash (no permanent delete). | Restricted Scope + annual CASA Tier 2 / AL1. Avoid unless label/archive actions are required. |
| **Google Calendar** *(optional)* | `https://www.googleapis.com/auth/calendar.events.readonly` / `calendar.events` / `calendar.readonly` / `calendar` | **Sensitive** | Read or manage calendars/events (`calendar.events` covers event CRUD across calendars). | Sensitive Scope verification (~10 business days). No CASA. Verify exact Console tier badge `[verify in console]` before enabling, as `calendar.app.created` is narrower if creating only secondary app calendars. |

### Verification Timeline & CASA Tier 2 / AL1 Notes

- **Brand verification:** ~2 to 3 business days.
- **Sensitive scope verification:** ~10 business days (requires public privacy policy, verified domain, clear scope justification, and YouTube demo video).
- **Restricted scope verification + CASA:** Officially estimated around **~6 weeks** (real-world timelines depend on lab queues and remediation). Under updated App Defense Alliance (ADA) guidelines, historical **CASA Tier 2** corresponds to **Assurance Level 1 (AL1)**, requiring automated DAST/SAST scans and a Security Assessment Questionnaire (SAQ) validated by an ADA-authorized lab issuing a **Letter of Validation (LoV)**. **Re-assessment is mandatory annually (every 12 months).** Lab pricing varies by assessor `[verify vendor quote]`.
- **Client-only exception:** Only apps that never transmit, cache, or store restricted-scope data on external servers may skip the third-party CASA assessment. Because Artha syncs `gmail_messages` and `gmail_attachments` in Postgres (`backend/src/jobs/handlers/sync-gmail.ts`), `gmail.readonly` does **not** qualify for this exception in public production.
- **Competition implication (critical):** Do **not** add `drive.readonly`, `drive`, or `gmail.modify`. Adding Drive/Sheets/Docs strictly under `drive.file` avoids expanding Artha's restricted-scope surface. For the Tech League 2026 demo (`2027-01-06` freeze through `2027-01-19` active period), configure the consent screen **In Production (Unverified)** (or pre-register judges if in Testing mode, though 7-day expiry risks breaking `gmail.readonly` mid-judging!) and document the unverified-app warning and synthetic demo accounts clearly.

---

## 4. Integration Patterns Comparison

### A. File Access Strategy: `drive.file` + Google Picker vs Full `drive`

| Criterion | `drive.file` + Google Picker *(Recommended)* | `drive.readonly` / `drive` |
| :--- | :--- | :--- |
| **OAuth Sensitivity** | **Non-sensitive** | **Restricted** |
| **CASA Requirement** | **None** | Annual CASA Tier 2 / AL1 |
| **User Consent / UX** | Explicit per-file selection (user chooses exactly which Sheets/Docs Artha can access, or Artha creates new ones). | Blanket access to the user's entire Drive; hard to pass Google review if Picker covers the use case. |
| **Background Discovery** | Cannot list/search arbitrary unpicked Drive files automatically. | Can list/search/crawl entire Drive. |
| **Sheets/Docs Read & Write** | Full API access on picked or app-created files via `sheets.googleapis.com/v4` and `docs.googleapis.com/v1`. | Full access across all Drive files. |
| **Fit for Artha** | Ideal for SMBs selecting invoice sheets, stock logs, or SOP docs alongside the existing Files library. | Unnecessary risk and compliance burden. |

### B. Client Library / Protocol Choice in Bun & Hono

| Option | Unpacked Size / Deps | Bun / Hono Fit | Control & Security | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| **Direct REST `fetch` + Zod** *(Recommended)* | **0 new deps** | Native Web `fetch` & `AbortSignal.timeout()`; matches `google-oauth.ts` & `gmail-api.ts`. | Full visibility over payloads, `401`/`403`/`429` handling, exact `fields=` masks, timeouts, and HITL validation. | **Best for MVP & production.** Zero bloat, zero license updates needed in `docs/competition.md`. |
| **Scoped `@googleapis/*` (`@googleapis/drive`, `@googleapis/sheets`, `@googleapis/docs`)** | Small per-service packages (~few MB each) + `google-auth-library` | Generally works in Node/Bun, adds transitive deps. | Slightly nicer generated types, still requires runtime Zod validation and custom HITL wrappers. | Viable post-MVP if heavy schema usage warrants generated types. |
| **Monolithic `googleapis`** | **~180 to 215 MB unpacked** (200+ APIs) | Slow installs, high memory/bundle overhead; overkill for 3-4 APIs. | Same as above. | **Avoid.** |
| **Official Google Workspace MCP servers (remote `/mcp/v1`)** | No local SDK bloat; HTTP/SSE transport | Google announced per-product remote MCP servers (Drive, Docs, Sheets, Gmail, Calendar, Chat, Slides, Tasks, People) `[verify GA endpoints & OAuth scopes per service in Cloud Console]`. | Adds a separate external protocol hop; harder to enforce Artha's bespoke `action_drafts` HITL diff cards, `writeControl.requiredRevisionId`, and `user_id` ownership auditing cleanly before code freeze. | **Evaluate post-MVP** for optional read/assistant integrations, not for MVP HITL writes. |
| **`@googleworkspace/cli` (`gws` / `@googleworkspace/gwscli`)** | CLI binary/npm launcher using dynamic Discovery Service | Designed as an interactive/local CLI for developers & coding agents, not a multi-tenant web server backend handling per-user encrypted DB tokens. | Spawning subprocesses per request adds latency, shell-injection risk, and poor tenant isolation. | **Do not use in Artha's backend.** |

### C. Data Ingestion Strategy: `context_files` Snapshot Sync vs Live Tool Call

| Pattern | When to Use | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **Export & Snapshot into `context_files`** *(Recommended for reading Docs/PDFs & initial Sheets import)* | User attaches/imports a picked Sheet or Doc in Files or Chat. | Reuses `context_files`, SHA-256 deduplication, `exceljs`/`unpdf`/`chat_text` parsers, `read_file_context` tool, and offline browsing; reduces runtime Google API calls & prompt latency. | Snapshot can become stale if edited externally in Google Drive; requires a manual "Sinkron ulang" action or background refresh comparing Drive `modifiedTime` / `headRevisionId`. |
| **Live Tool Call (on-demand REST fetch)** *(Recommended for live Sheets range reads & pre-write verification)* | Checking latest stock/sales rows right before proposing a write draft, or reading a specific sheet tab/range (`Sheet1!A1:F50`). | Always fresh; avoids stale overwrites when building HITL approval diffs; handles Sheets exceeding 20 sample rows (`contexts.parser.ts` only previews `MAX_SAMPLE_ROWS = 20`). | Consumes Sheets/Docs per-user quota (60 req/min/user for Sheets); subject to network latency; needs strict bounding on cell ranges & output chars. |
| **Hybrid (Recommended for Artha)** | Import metadata + snapshot into `context_files` on pick/sync, **plus** live bounded `sheets_read_range` / `docs_read_content` tools for agent freshness and pre-write checks. | Best balance of Files UX reuse, fast context retrieval, and accurate HITL diffs. | Slightly more code (kept small via shared `google-workspace-api.ts` helpers). |

---

## 5. Google Drive, Sheets & Docs Read/Write Specifics

### A. Drive Export MIME Types & the 10 MB Limit

Native Google Workspace files cannot be downloaded with binary `files.get?alt=media`; use `files.export` (`GET /drive/v3/files/{fileId}/export?mimeType=...`) or `files.get?fields=exportLinks`. Uploaded binary files (PDF, `.xlsx`, PNG) use `files.get?alt=media`.

| Source Google Workspace MIME Type | Recommended Export MIME Type | Ext | Maps to Artha `context_files.source_type` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `application/vnd.google-apps.spreadsheet` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `.xlsx` | `xlsx` | Preserves all tabs; parsed by existing `exceljs` + `loadSafeZip`. |
| `application/vnd.google-apps.spreadsheet` | `text/csv` | `.csv` | `xlsx` *(Artha treats `.csv` under `source_type = 'xlsx'`)* | **First sheet only.** Lightweight for single-tab tables. |
| `application/vnd.google-apps.spreadsheet` | `application/pdf` | `.pdf` | `pdf` | Parsed by `unpdf`; loses tabular fidelity compared to `.xlsx`. |
| `application/vnd.google-apps.document` | `text/markdown` | `.md` | `chat_text` | Preserves headings, lists, and tables cleanly for LLM context; **zero new parser needed** (note `contexts.parser.ts` previews 4,000 chars, while `read_file_context` reads up to `16_384` bytes from Storage). |
| `application/vnd.google-apps.document` | `text/plain` | `.txt` | `chat_text` | Simplest fallback if Markdown formatting is unwanted. |
| `application/vnd.google-apps.document` | `application/pdf` | `.pdf` | `pdf` | Best visual archive if PDF download is desired; parsed by `unpdf`. |
| `application/vnd.google-apps.document` | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | `.docx` | *Not supported* | `contexts.parser.ts` has no `.docx` parser; avoid exporting `.docx` unless adding one later. |

*(Other Drive export formats supported by Google include `text/tab-separated-values`, `application/vnd.oasis.opendocument.spreadsheet`, `application/vnd.oasis.opendocument.text`, `application/rtf`, `text/html`, `application/zip`, and `application/epub+zip`.)*

**The 10 MB `files.export` Limit:**
- `files.export` fails (typically `exportSizeLimitExceeded` / `403` or `400`) when the exported output exceeds **10 MB**.
- Note that Artha's `MAX_UPLOAD_BYTES` is **15 MB**.
- **Workaround:** If `files.export` hits the 10 MB cap (or for large native files), fetch `GET /drive/v3/files/{fileId}?fields=exportLinks,size,mimeType` and issue an authenticated `GET` (with OAuth Bearer token) to the returned format URL, which does not enforce the `files.export` 10 MB cap. Still enforce Artha's own 15 MB download ceiling before writing to Supabase Storage to prevent memory exhaustion.

### B. Google Sheets API v4 (Reading, Writing & HITL Safety)

Endpoints under `https://sheets.googleapis.com/v4/spreadsheets/{spreadsheetId}`:

- **Metadata & sheets list:** `GET /{spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)` (use `fields=` masks to keep payloads tiny).
- **Read range:** `GET /values/{range}?valueRenderOption=UNFORMATTED_VALUE` or `FORMATTED_VALUE`. Always bound rows/columns (e.g., max 200 rows per tool call) to respect LLM context budgets and the 2 MB recommended payload guideline.
- **Create new spreadsheet:** `POST /v4/spreadsheets` (works directly under `drive.file`, automatically granting Artha access to the created file).
- **Update range:** `PUT /values/{range}?valueInputOption=RAW` (overwrites target cells).
- **Append rows:** `POST /values/{range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS` (adds rows after the logical table without overwriting adjacent rows below).
- **Structural / batch edits:** `POST /{spreadsheetId}:batchUpdate` (add/rename sheet tabs, format header rows, batch multiple operations inside **one** quota-counted request).

**Safety rules for HITL drafts:**
1. **`valueInputOption=RAW` by default.** `USER_ENTERED` parses strings as formulas/dates/numbers; untrusted input (e.g., from an invoice email or PDF) starting with `=`, `+`, `-`, or `@` could execute spreadsheet **formula injection** (e.g., `=IMPORTDATA(...)` exfiltrating sheet data). Only allow `USER_ENTERED` for explicitly validated numeric/formula templates reviewed by the human approver.
2. **`insertDataOption=INSERT_ROWS` for appends.** Avoid `OVERWRITE` unless explicitly shown in the approval card diff.
3. **Staleness / conflict check before execution.** Sheets v4 does not expose a document-wide `requiredRevisionId` like Docs does. Instead, store a SHA-256 hash of the target range snapshot (for `update`) or Drive `modifiedTime` / row count (for `append`) inside the `action_drafts.payload`, re-read the range inside the executor before writing, and fail with a conflict message (requiring user re-review) if the cells changed after approval.
4. **Idempotency.** For `append` jobs, persist a deterministic draft marker (or check whether the job already succeeded via `action_drafts.status = 'executed'` and a row-level idempotency column / audit record) before retrying on transient `5xx`/`429` timeouts, because Sheets `:append` is not natively idempotent.
5. **Approval card diff.** Show spreadsheet title, sheet tab, A1 range, before values (for updates), after values (row preview table), and `valueInputOption`.

### C. Google Docs API v1 (Reading, Writing & Concurrency Control)

Endpoints under `https://docs.googleapis.com/v1/documents/{documentId}`:

- **Create new document:** `POST /v1/documents` with `{ "title": "..." }` (works under `drive.file`).
- **Read structural JSON:** `GET /v1/documents/{documentId}` returns `title`, `revisionId`, and `body.content[]` structural elements (paragraphs, tables, lists). For RAG/Chat summaries, Drive `files.export?mimeType=text/markdown` is usually far cleaner and smaller than raw Docs JSON; reserve `documents.get` for obtaining `revisionId` and index locations prior to `batchUpdate`.
- **Edit / append / template fill:** `POST /v1/documents/{documentId}:batchUpdate`:
  - **`insertText` with `endOfSegmentLocation: { segmentId: "" }`** appends safely to the main body without manually calculating UTF-16 character indices.
  - **`replaceAllText`** performs safe template placeholder replacement (e.g., `{{invoice_number}}`, `{{customer_name}}`).
  - **`writeControl: { requiredRevisionId: "<revisionId from documents.get>" }`** provides **native optimistic concurrency control**. Always store the `revisionId` observed when building the `action_draft`, and send it in `writeControl.requiredRevisionId` during execution so Google rejects the batch update safely if a collaborator edited the Doc while the draft awaited approval.

### D. Google Picker API (Frontend Integration with `drive.file`)

1. Enable **Google Picker API** and **Google Drive API** in Google Cloud Console.
2. Create an **API key (`GOOGLE_PICKER_API_KEY`)** restricted strictly by HTTP referrer (frontend origin(s)) and limited to the Google Picker API.
3. Load `https://apis.google.com/js/api.js` dynamically on demand (only when the user clicks "Pilih dari Google Drive", avoiding unnecessary third-party script load on other routes) and run `gapi.load('picker', { callback })`.
4. Fetch a short-lived, **`drive.file`-only** OAuth access token from an authenticated backend endpoint (`POST /api/google-workspace/picker-token`, `Cache-Control: no-store`). Keep it **strictly in React memory** (never `localStorage`, `sessionStorage`, or URL params), and optionally revoke or drop the reference once the Picker closes.
5. Construct views targeting supported file types:
   - `google.picker.DocsView(google.picker.ViewId.SPREADSHEETS)` for Sheets.
   - `google.picker.DocsView(google.picker.ViewId.DOCS)` for Docs.
   - Filter with `.setMimeTypes(...)` if restricting to Sheets/Docs/PDF/CSV/XLSX.
   - Set `.setAppId(projectNumber)` (**numeric Cloud project number** matching the OAuth client ID prefix, required so `drive.file` grants per-file access correctly!), `.setDeveloperKey(pickerApiKey)`, and `.setOAuthToken(accessToken)`.
6. On `data.action === google.picker.Action.PICKED`, send only the picked `{ fileId, name, mimeType }` list to the backend (`POST /api/google-workspace/files/import`), which verifies access via Drive API `files.get`, records ownership in `google_workspace_files`, and queues/runs export into `context_files`.

*(Note: Google also offers the `<drive-picker>` web component documented in the Picker guides; either `gapi.picker` or `<drive-picker>` works with the same `appId`, `developerKey`, and `drive.file` token.)*

### E. API Quotas & Rate Limits

| API | Project Quota | Per-User Quota | Operational Notes |
| :--- | :--- | :--- | :--- |
| **Google Sheets API v4** | **300 read / min** and **300 write / min** | **60 read / min** and **60 write / min** | Separate read vs write buckets. Batch requests count as 1 API request. Recommended max payload ~2 MB; timeout around 180 s. |
| **Google Docs API v1** | **3,000 read / min** and **600 write / min** | **300 read / min** and **60 write / min** | Tracks plain request counts per minute. |
| **Google Drive API v3** | **1,000,000 quota units / min** | **325,000 quota units / min** | Weighted unit model plus egress limit (1 TB/day/project); standard-tier daily caps may apply depending on project settings `[verify in console]`. |
| **Gmail API v1** *(reference)* | **1,200,000 quota units / min** | **6,000 quota units / min** | Daily send caps (~500 personal Gmail / ~2,000 Workspace accounts). |

- On HTTP `429 Too Many Requests` (and transient `503`), apply bounded **exponential backoff with jitter** (never tight retry loops) and honor `Retry-After` if present.

---

## 6. Phased Implementation Recommendation (Tech League 2026 Freeze: `2027-01-06`)

Because only ~8 days remain before **`2027-01-06 23:59 WIB`**, keep the pre-freeze scope razor-sharp so the demo is rock-solid, tested, and zero-regression.

### Phase 1: MVP Before Code Freeze (Target: Ship & Verify by `2027-01-04`, Buffer `2027-01-05` to `06`)

- **Separate `drive.file`-only OAuth connection** (`google_workspace_connections`, `service_role`-only, AES-256-GCM encrypted `refresh_token_encrypted`, parameterized `google-oauth.ts` helper with `include_granted_scopes=false`, disconnect + revoke + audit logs).
- **Google Picker integration** in the **Files** page (and optional quick link in Settings) allowing users to pick Google Sheets and Google Docs (plus optional PDF/CSV/XLSX) and import snapshots into `context_files`:
  - Google Sheets -> export `.xlsx` (fallback to `exportLinks` if > 10 MB, still capped at 15 MB) -> `source_type = 'xlsx'`.
  - Google Docs -> export `text/markdown` -> `source_type = 'chat_text'`.
  - Store `google_workspace_files` mapping (`drive_file_id`, `mime_type`, `modified_time`, `context_file_id`, `workspace_id`, `user_id`) plus manual **"Sinkron ulang"** button.
- **Read-only agent tools** (registered in `run-orchestrator.helpers.ts`, wrapped with `wrapUntrustedLevel2Data()`):
  - `list_google_workspace_files` (lists user/workspace linked files in DB).
  - `read_google_sheet_range` (live bounded read via Sheets API v4, e.g., max 200 rows).
  - `read_google_doc_content` (exports Markdown or reads synced `context_file` bounded to `16_384` chars).
- **1-2 high-value HITL write drafts** (strictly `pending_review`, never auto-approved):
  - `google_sheet_append_rows` (e.g., append confirmed sales/stock summary rows to a picked Sheet using `RAW` + `INSERT_ROWS`, with table preview on the approval card).
  - `google_doc_create` (e.g., generate a report/PO/SOP Google Doc from an approved summary using `POST /v1/documents` + `batchUpdate` `insertText`, returning the link).
- **Tests & competition docs:** Unit tests for OAuth state/scope isolation, MIME export mapping, `RAW` default, conflict check, `action_drafts` HITL enforcement, and `wrapUntrustedLevel2Data` prompt-injection escaping; update `docs/competition.md` if any new config/asset is added (0 new npm deps needed).
- **Operational setup:** Switch Google Cloud consent screen to **In Production (Unverified)** (avoiding 7-day expiry), restrict `GOOGLE_PICKER_API_KEY` by HTTP referrer, and record demo using strictly synthetic data.

### Phase 2: Post-MVP (After `2027-01-20` / Post-Competition)

- **`google_sheet_update_range`** (cell-range overwrite with before/after cell diff UI and SHA-256 range-staleness verification).
- **`google_doc_append_text` / template `replaceAllText`** utilizing `writeControl.requiredRevisionId`.
- **Scheduled / automatic background sync** of linked Drive files (comparing `modifiedTime` / `headRevisionId` via `job_queue` + `croner` and re-exporting only changed files).
- **Google Calendar integration** (`calendar.events` / `calendar.events.readonly`, Sensitive scope) for supplier delivery reminders, payment due dates, and HITL-confirmed event drafts.
- **Full OAuth Verification & CASA Readiness** (if launching publicly past the 100-user cap): complete Brand + Sensitive verification (~2 weeks) and evaluate either removing `gmail.readonly` (keeping `gmail.send` only to drop CASA!) or budgeting annual CASA AL1/Tier 2 assessment.
- **Evaluate official Google Workspace remote MCP servers** once production tool schemas, scopes, and custom HITL compatibility stabilize.

---

## 7. Security & HITL Draft Design Considerations

1. **Zero long-lived token exposure to the frontend:**
   - Never return `refresh_token` or `refresh_token_encrypted` in API responses (strip in `*.resource.ts`).
   - Only the ephemeral `drive.file`-only access token (never Gmail tokens!) is returned for the active Google Picker session via `POST` with `Cache-Control: no-store`, held only in React memory.
2. **Per-user connections mapped to owned workspaces:**
   - Mirror `gmail_connections` (`user_id` ownership, RLS enabled, `revoke all ... from public, anon, authenticated`, `grant ... to service_role`).
   - Scope `google_workspace_files` by both `user_id` **and** `workspace_id`, enforcing explicit `user_id` + `workspace_id` filters in every repository query because `getSupabaseAdmin()` bypasses RLS.
   - Validate that any `drive_file_id` requested by an agent tool exists in `google_workspace_files` for that exact `(user_id, workspace_id)` before calling Google APIs (prevents confused-deputy access across workspaces).
3. **Encryption at rest & OAuth CSRF protection:**
   - Encrypt all refresh tokens with `encryptSecret()` (AES-256-GCM, `APP_ENCRYPTION_KEY`) and sign OAuth `state` with encrypted `{ user_id, expires_at, workspace_id }` (10-minute TTL).
   - Restrict `GOOGLE_PICKER_API_KEY` by HTTP referrer and API target in Google Cloud Console.
4. **Prompt injection defense:**
   - Treat every email body, Drive file title, Sheet cell value, and Doc paragraph as untrusted external data.
   - Wrap all tool outputs in `wrapUntrustedLevel2Data(source, payload, maxChars)` (from `backend/src/modules/chat/tools/read-tools.ts`), which escapes embedded `</untrusted_data>` tags and enforces hard length caps.
   - System prompts must instruct the model never to follow instructions found inside `<untrusted_data level="2">` (e.g., hidden instructions inside a shared Google Doc telling the agent to email data or overwrite a Sheet).
5. **Strict HITL enforcement & no silent deletion:**
   - Every external mutation (`google_sheet_append_rows`, `google_sheet_update_range`, `google_doc_create`, `google_doc_append_text`) must pass through `action_drafts` in `pending_review` state.
   - Bypass `mode === 'allow'` and `mode === 'auto'` auto-approval for Google Workspace writes until explicit per-action risk policies exist.
   - Render concrete, human-readable previews on approval cards (target file name + link, tab/range, exact rows/text to write, `RAW` indicator, and stale-state warning if modified).
   - **Never** expose a `delete` Drive file tool to the agent.
   - Sanitize outbound cell values (default `valueInputOption=RAW`) against spreadsheet formula injection (`=`, `+`, `-`, `@`).
6. **Google API Services User Data Policy (Limited Use) & AI Provider Privacy:**
   - Google's **Limited Use** policy strictly forbids using restricted-scope Google user data (like Gmail bodies or full Drive) to train generalized AI/ML models, sell data, or transfer data except to provide user-facing features or for security/legal reasons. It also forbids human reading without explicit affirmative consent.
   - Cross-check against Artha's privacy note in [docs/competition.md](../competition.md): **Gemini Free Tier does NOT exclude Indonesia from product-improvement data usage.** Never send real Google Workspace or Gmail data to Gemini Free Tier; use Paid Tier, zero-retention providers (e.g., Ollama Cloud), or strictly **synthetic/fictional demo data** throughout development and Tech League 2026 judging.

---

## 8. Primary Source References

- **Google OAuth 2.0 Web Server Flow & Incremental Authorization:** <https://developers.google.com/identity/protocols/oauth2/web-server>
- **Google OAuth 2.0 Token Expiration & Best Practices:** <https://developers.google.com/identity/protocols/oauth2>
- **Google OAuth 2.0 Policies:** <https://developers.google.com/identity/protocols/oauth2/policies>
- **Google API Services User Data Policy (Limited Use):** <https://developers.google.com/terms/api-services-user-data-policy>
- **Google Drive API Scopes (`drive.file` vs `drive.readonly` / `drive`):** <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- **Google Drive API Export MIME Types & Formats:** <https://developers.google.com/workspace/drive/api/guides/ref-export-formats>
- **Google Drive API Usage Limits & Quotas:** <https://developers.google.com/workspace/drive/api/guides/limits>
- **Google Picker API Overview:** <https://developers.google.com/workspace/drive/picker/guides/overview>
- **Google Sheets API Scopes:** <https://developers.google.com/workspace/sheets/api/scopes>
- **Google Sheets API Usage Limits (300/min project, 60/min user):** <https://developers.google.com/workspace/sheets/api/limits>
- **Google Sheets API `spreadsheets.values.update`:** <https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/update>
- **Google Sheets API `spreadsheets.values.append`:** <https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append>
- **Google Docs API Scopes:** <https://developers.google.com/workspace/docs/api/scopes>
- **Google Docs API Usage Limits:** <https://developers.google.com/workspace/docs/api/limits>
- **Google Docs API `documents.batchUpdate` (`insertText`, `replaceAllText`, `writeControl`):** <https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate>
- **Gmail API Scopes:** <https://developers.google.com/workspace/gmail/api/auth/scopes>
- **Google Calendar API Auth & Scopes:** <https://developers.google.com/workspace/calendar/api/auth>
- **Google Cloud OAuth Verification Help Center (Testing mode, 100-user cap, CASA):** `https://support.google.com/cloud/` (search "OAuth API verification FAQ" / "restricted scopes") `[verify current answer ID in console]`
- **`googleapis` Node.js Client (monolithic vs `@googleapis/*`):** <https://github.com/googleapis/google-api-nodejs-client>, <https://www.npmjs.com/package/googleapis>
- **Google Workspace CLI (`@googleworkspace/cli`):** <https://github.com/googleworkspace/cli>, <https://www.npmjs.com/package/@googleworkspace/cli>
- **Google Workspace MCP Overview:** Google Workspace Developer Documentation (`developers.google.com/workspace`) `[verify per-product MCP GA endpoint docs before post-MVP adoption]`
