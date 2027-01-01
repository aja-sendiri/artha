# Product & Domain Rules

Domain invariants for **Artha**, a Human-in-the-Loop (HITL) AI operations copilot for Indonesian SMBs (UMKM). Grounded rules reflect live code and schema.

## Grounded Rules

### Draft-First Approval Lifecycle (`action_drafts`)

Schema: [0001_initial_schema.sql](../backend/src/db/migrations/0001_initial_schema.sql). Logic: [approvals.service.ts](../backend/src/modules/approvals/approvals.service.ts).

- Supported `action_type` values (13 total): `record_purchase`, `record_sale`, `stock_adjustment`, `purchase_order_draft`, `invoice_draft`, `followup_message`, `google_sheet_create`, `google_sheet_append_rows`, `google_sheet_update_range`, `google_doc_create`, `google_doc_edit_text`, `google_calendar_event_create`, `google_calendar_event_update`.
- Google Workspace actions (`google_sheet_*`, `google_doc_*`) and Google Calendar actions (`google_calendar_event_create`, `google_calendar_event_update`) are strictly **manual-only HITL** (`isManualOnlyExternalActionType`): they are omitted from `chat_session_policies` and `workspace_action_policies` constraints, rejected with `400` if `permission_scope` is `'session'` or `'always'`, and never auto-approved in `auto` or `allow` mode. Google Workspace edits target the user's original Google file (`external_file_id`) using `valueInputOption=RAW` for Sheets and `writeControl.requiredRevisionId` for Docs. Google Calendar drafts are created only through `draft_google_calendar_event_create` and `draft_google_calendar_event_update` (rejected by `POST /api/approvals` and the generic draft tool).
- The agent cannot create a contact draft whose email would be empty: `purchase_order_draft` needs `name` and `qty` on every `payload.items` entry, `invoice_draft` needs such items or `total_amount`, and `followup_message` needs `payload.message`.
- An approved email `followup_message` becomes `failed` when its contact has no valid email address; add the address, then retry. Orders and invoices are still recorded, and only their email is skipped. The chat card and approval detail warn about a missing address before approval.
- Supported `status` values: `pending_review`, `approved`, `executing`, `rejected`, `executed`, `failed`.
- Default status on creation is `pending_review`.
- Decisions (`approve` / `reject`) perform a **conditional transition** strictly from `pending_review` -> `approved` or `rejected`. Non-pending drafts return `409 Conflict`; missing drafts return `404 Not Found`.
- Every `action_drafts` row requires an `idempotency_key` unique per workspace (`uq_action_drafts_workspace_idempotency`). Duplicate keys map Postgres error `23505` to a conflict error.

### Audit Trail (`audit_logs`)

- Rewinding a chat rejects its drafts created after that message that are still `pending_review`, with a fixed reason and the usual audit row. Approved and executed drafts never change. Rewound `agent_runs` stay in the database without a trigger message, so they still count toward the daily limit but no longer load in the chat.
- Approval decisions record an append-only row in `public.audit_logs` (`entity_type: 'action_draft'`, `event: 'approval_approved' | 'approval_rejected'`, decision metadata).
- Users can edit numbers and content while a draft is `pending_review`; each edit records `event: 'approval_edited'` with `changed_fields` and the `previous` content, so the original AI proposal stays traceable.
- Deleting a draft records `approval_deleted` with its title. Automatic approvals carry `auto_approved: true` and `mode`, and the UI labels them separately from decisions by the user.
- Other audited events: file changes, email results, `policy_revoked`, and account events (`gmail_connected`, `gmail_disconnected`, `profile.updated`, `auth.logout`). Account events have no workspace of their own, so they are stored in the default workspace.
- Manual stock edits write a `stock_movements` row in the same SQL statement as the product change. Products and contacts are audited as `product_created`, `product_updated` (with `stock_before` and `stock_after`), `contact_created`, and `contact_updated`.
- Public API resources omit internal fields (`user_id`, `idempotency_key`) via `approvals.resource.ts`.

### Notifications

- A draft that stays `pending_review` after creation adds 'Draf menunggu persetujuan'. Automatically approved drafts do not. Deciding or deleting the draft removes it.
- Drafts that queue a contact email notify only once, with the email result. Stock records, non-email messages, and failures notify when the draft runs.

### Confidence & Numeric Display

- `confidence_score` is constrained to `0..100` (or `null`) in Postgres and clamped to `0..100` in [approvals.resource.ts](../backend/src/modules/approvals/approvals.resource.ts).
- Postgres `numeric` columns (`confidence_score`, `total_amount`) are parsed defensively from `number | string | null` before serialization.

### No Fabricated Business Data & Synthetic-Only Rule

- Keep empty, loading, and error states honest in the UI. Do not seed fake metrics, testimonials, or realistic-looking mock business records into production UI components.
- All personal data used in seeds, demo accounts, screenshots, posters, videos, and pitch decks must be synthetic/fictional (or open data under a valid license) per [docs/competition.md](competition.md).

## Competition Agentic AI Alignment (Tech League 2026)

Required criteria from the competition guidebook ([docs/competition.md](competition.md), p. 7 & 15):

| Criterion | Implementation |
| :--- | :--- |
| Beyond text generation | Approved drafts run in the worker: ledger rows, stock changes, and email ([execute-approval.ts](../backend/src/jobs/handlers/execute-approval.ts), [send-email.ts](../backend/src/jobs/handlers/send-email.ts)) |
| Tool calling / action execution | Zod-validated tools read products, contacts, approval history, files, Gmail, Google Workspace, and Google Calendar (`list_google_calendars`, `read_google_calendar_events`), ask the user, and create drafts (including `draft_google_calendar_event_create`, `draft_google_calendar_event_update`) ([tools/](../backend/src/modules/chat/tools/)) |
| Reasoning & task decomposition | Bounded multi-step loop, default 6 steps via `AI_MAX_STEPS` ([run-orchestrator.ts](../backend/src/modules/chat/agent/run-orchestrator.ts)) |
| Human-in-the-loop (HITL) | `manual` mode is the default and every draft waits in `pending_review`; see the agent modes below |

## Agent & Execution Rules

- **Agent modes:** `plan` creates no drafts. `manual` always waits for the user. `auto` approves only action types the user allowed for the session or workspace. `allow` approves every draft without a duplicate warning. Automatic approvals are logged with `auto_approved: true` in `audit_logs`. In `auto` and `allow`, an approved draft can send email or change stock without a per-draft confirmation, so demo the HITL criterion in `manual`.
- **Mandatory authentication & tenant isolation:** every route except `/api/health` requires a verified user. Workspace data also requires `X-Workspace-Id`, and every query filters by `user_id` and `workspace_id`.
- **No direct side effects from tools:** agent tools only read data or persist an `action_drafts` row. Side effects run in the worker after approval.
- **Idempotent asynchronous execution:** jobs run from the Postgres `job_queue` table with unique idempotency keys **plus** draft status checks (delivery is at-least-once, not exactly-once).
- **Hostile document parsing:** uploads are untrusted. [contexts.parser.ts](../backend/src/modules/contexts/contexts.parser.ts) checks file signatures and caps archive entries, decompressed size, and PDF pages. Text from files and images reaches the agent as untrusted data. Parsing runs in the API process without an isolated timeout.
- **AI stack compliance:** follow [docs/research/agent-stack-best-practices.md](research/agent-stack-best-practices.md) when changing `ai`, provider, or document-parsing code (for example: do not combine `Output.object` with function tools in a single Groq request).
- **Exact monetary handling:** amounts use `numeric(15, 2)` in Postgres and Rupiah formatting via the `id-ID` locale.
