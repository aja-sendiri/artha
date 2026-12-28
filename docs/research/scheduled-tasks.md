# Scheduled Tasks & Agent Automations Research (2026-12-27)

Scope: Primary-source research supporting `aja-sendiri/artha#57` ("Scheduled Task") ahead of the Tech League 2026 code freeze (`2027-01-06 23:59 WIB`). This document complements [chat-ai-agentic-architecture.md](chat-ai-agentic-architecture.md) and [agent-stack-best-practices.md](agent-stack-best-practices.md), and verifies live constraints directly against Artha's `backend/` and `frontend/` source trees plus installed packages (`bullmq@6.9.0`).

Items marked `[unverified]` reflect details that were contradictory across search snippets, observed only in summarized search results without direct page retrieval, or not confirmed on an official vendor page during this research pass. Confirm those items before relying on them in production.

---

## 1. What Is a Scheduled Task in AI Agents?

An AI agent **scheduled task** (also branded **automation** or **routine**) is a persisted instruction bundle (prompt + context/skills + scope + permission policy + trigger definition) that invokes an agent run without the user manually typing in chat.

Modern agent products distinguish two trigger families:

| Trigger Category | Mechanism | Examples | Scope Recommendation for Artha `#57` |
| :--- | :--- | :--- | :--- |
| **Time-based** | Cron expression (`0 8 * * 1-5`), fixed interval (every N hours/days), or one-shot timestamp (`run_at`) evaluated in an explicit IANA timezone | Daily morning stock check, weekly unpaid-invoice digest, end-of-month recap | **MVP (core)** |
| **Event-based** | External or internal event fires an agent run (Gmail message received, file uploaded, webhook POST, GitHub PR event, threshold crossed) | Parse incoming supplier invoice email immediately, flag new receipt upload, respond to HTTP webhook | **Phase 2** (post-freeze) |

Time-based triggers are deterministic, bounded in frequency, easy to reason about for UMKM owners, and safe to budget against LLM rate limits. Event-based triggers require burst protection, deduplication of upstream webhook retries, event filtering rules, and stricter indirect prompt injection defenses because untrusted external events directly invoke the agent.

---

## 2. Primary-Source Survey of Existing AI Agent Products

### Summary Comparison

| Product | Surface & Naming | Trigger Types | Execution Environment | Timezone & Missed-Run Policy | Isolation & Permission Model | Review / Output UX |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Claude Code** | `/loop` (CLI), Desktop Scheduled Tasks, Cloud Scheduled Tasks (formerly Routines, `/schedule`) | Cron / interval / one-shot; Cloud adds API POST + GitHub events | `/loop`: active CLI session; Desktop: local app; Cloud: Anthropic-managed infra | Local time (Desktop); catch-up runs **one** most recent missed slot within 7 days `[unverified]` | Optional Git worktree isolation (Desktop); fresh repo clone (Cloud); pre-approved tool modes | Dedicated **Scheduled tasks** list + spawned sessions / run output |
| **OpenAI Codex** | Codex app Automations (plus ChatGPT **Scheduled** view) | Recurring schedule / cron; app events on supported integrations | Local desktop app (requires machine awake) or cloud workspace sessions | Explicit timezone in prompt/schedule; test interactively first | Sandbox (`read-only` / `workspace-write`) + approval policy (`on-request` / `never` / auto-review) + Git worktree isolation | Centralized **Scheduled** / inbox review queue with unread indicators, pause/resume/edit/run-now |
| **Google Antigravity** | `/automation` (persistent, formerly Scheduled Tasks) & `/schedule` (session timer) | 5-field cron + `CRON_TZ=<IANA>` (`/automation`); duration/time/cron (`/schedule`) | Local sidecar (`~/.gemini/config/sidecars/<id>/sidecar.json`) or Cloud Remote Agents | Explicit `CRON_TZ=<IANA zone>` prefix pinned in `sidecar.json` | Rehearsal run records `agent_permissions` (`workspace_uris`, `access_grants`); unattended runs deny ungranted actions; starts **Paused** | Automations tab with Paused/Active state, fresh or reused conversation |
| **ChatGPT Scheduled Tasks** | **Scheduled** sidebar + natural language in chat | One-time, daily, hourly (paid), natural language ("every weekday at 9 AM") | OpenAI cloud (or desktop app when accessing local project files) | User clock / target window (`+/- 5 min` start jitter noted in Help Center) | Tied to parent chat; auto-pauses when inactive or missing input/approval | Push / email / both (`Settings > Notifications`), edit via panel or parent chat |

### 2.1 Claude Code (Anthropic)

- **Three tiers separated by persistence and host:**
  1. **In-session polling (`/loop` / `/proactive`):** Repeats a prompt inside an open CLI session (minimum 1-minute interval). Stops when the terminal closes, skips missed ticks while busy (fires once when idle), and auto-expires after a safety cap (reported as 7 days in recent docs, with an older snippet mentioning 3 to 7 days `[unverified]`).
  2. **Desktop Scheduled Tasks:** Machine-local scheduler in the Claude Desktop app with direct access to local files and MCP servers. Requires the computer to be awake and the app open.
  3. **Cloud Scheduled Tasks (formerly Routines):** Configured via `/schedule` (alias `/routines`) or `https://claude.ai/code/routines`. Runs on Anthropic-managed infrastructure on a fresh repository clone even when the user's laptop is closed. Supports **Schedule** (recurring/one-off), **API** (HTTP POST with bearer token), and **GitHub** (PR/push/release events). Available on Pro, Max, Ultra, Team, and Enterprise plans (research preview `[unverified]` current GA status).
- **Notable design patterns:**
  - **Catch-up cap:** Desktop tasks missed while asleep reportedly fire **at most one catch-up run** for the most recent missed slot within the last 7 days `[unverified]`, preventing catch-up storms.
  - **Worktree isolation:** Optional per-run Git worktree keeps unattended edits isolated from uncommitted user work.
  - **Permission persistence:** Tool approvals granted during a supervised run can be reused; unapproved mutating calls can stall unattended execution.
- **Sources:** `https://claude.ai/code/routines`, Claude Code official docs on `code.claude.com` (scheduled tasks, `/loop`, routines; exact sub-paths not directly fetched in this pass `[unverified]`).

### 2.2 OpenAI Codex (Automations)

- **Core model:** Codex app Automations turn any prompt (optionally paired with reusable **Skills**) into a recurring background agent run targeting a repository or workspace.
- **Execution & isolation:**
  - Local runs require the desktop app and machine awake; cloud/workspace tasks run on managed environments.
  - Uses isolated **Git worktrees** so background runs do not pollute the user's active working tree.
  - Governed by Codex's two-layer safety model: a **sandbox** boundary (`read-only` or `workspace-write`, restricted network and protected `.git` paths) plus an **approval policy** (`on-request`, `never`, or auto-review for low-risk crossings).
- **Review queue & lifecycle UX:**
  - Completed runs surface in a centralized **Scheduled** view / review inbox with unread indicators so the user reviews results asynchronously instead of trusting silent background edits.
  - Controls include create, edit prompt/schedule, manual **"Run now"**, pause/resume, delete, and inspecting run history.
  - OpenAI docs recommend testing a prompt interactively in a standard session before binding it to a schedule, and specifying timezone, reporting window, and empty-result behavior.
- **Sources:** `https://developers.openai.com`, `https://learn.chatgpt.com`, OpenAI Help Center (exact article URLs were returned via redirect summaries `[unverified]`).

### 2.3 Google Antigravity

- **Two distinct primitives documented on `antigravity.google`:**
  1. **`/automation` (persistent background jobs, formerly Scheduled Tasks):** Managed from the Automations tab or interactively via `/automation`.
     - Local automations persist as `~/.gemini/config/sidecars/<automation-id>/sidecar.json` with `"builtin": "schedule"`, `"restart_policy": "always"`, and `args` starting with `CRON_TZ=<IANA zone> <5-field cron>` followed by `agentapi new-conversation -- "<self-contained prompt>"`.
     - Cloud automations on Antigravity Web run on Remote Agents (eligible plans) and always start a fresh conversation per run; local automations can reuse the latest unarchived conversation or start fresh.
     - **Paused by default:** Newly created automations start in the **Paused** state until explicitly activated.
     - **Rehearsal & least-privilege permissions:** During setup, the agent encourages a supervised test run to record explicit `agent_permissions` (`workspace_uris`, `access_grants`). Unattended runs automatically deny actions outside pre-granted scopes rather than stalling or silently escalating.
  2. **`/schedule` (conversation-scoped timers):** Non-blocking one-shot timers or 5-field cron expressions that wake the agent inside an active conversation. Lives and dies with that conversation.
- **Sources:** `https://antigravity.google/docs/sidecars` and Antigravity automation/schedule docs (`antigravity.google/docs/automations`, `antigravity.google/docs/commands/schedule`; exact slugs observed via search grounding `[unverified]`).

### 2.4 OpenAI ChatGPT Scheduled Tasks

- **User-facing UX benchmark (strong fit for non-technical SMB users):**
  - Created via **natural language in chat** (e.g., *"Every weekday at 9 AM, ..."*) or a simple form under **Scheduled > New task** (prompt + run time/frequency).
  - Editable both via the **Scheduled** panel and conversationally in the parent thread.
  - Delivery configured via **Settings > Notifications** (Push, Email, or both) with deep links to **Manage tasks**.
  - Target start time allows roughly `+/- 5 minutes` scheduling jitter to smooth backend load.
- **Limits & lifecycle:**
  - Reported active (non-paused) task caps by tier: Free/Go `3`, Plus `5`, Business/Edu `10`, Pro/Enterprise `15` `[unverified]` (confirm exact numbers directly on OpenAI Help Center if quoting publicly).
  - Free tier limited to daily flexible windows; paid tiers allow exact times and up to hourly cadence.
  - Auto-pauses tasks that become inactive, require unfulfilled input/approval, or lose their parent chat. Paused tasks do not count against active caps.
  - **Takeaway for Artha:** Adopt the plain-language frequency presets + **Scheduled** management panel + explicit Push/Email/In-App notification settings, but keep prompts editable cleanly in a dedicated task record so deleting a chat never silently breaks a business workflow.
- **Sources:** OpenAI Help Center (`help.openai.com` "Scheduled tasks in ChatGPT", exact article ID not directly fetched `[unverified]`).

---

## 3. Common UX & Lifecycle Patterns Across All Four Products

1. **Create:** Name/title, self-contained prompt, schedule/frequency preset (daily, weekdays, weekly, monthly, or custom cron) + one-shot option, explicit IANA timezone, optional attached skills/context, and run mode (read-only digest vs. draft-creating action).
2. **Test before activating:** Antigravity and Codex both emphasize running a task once manually before enabling unattended runs; Antigravity starts new automations in **Paused** state.
3. **List & status:** Dedicated **Scheduled** view showing `active`, `paused`, `running`, `last_status` (`completed` / `waiting_input` / `failed`), `next_run_at`, and `last_run_at`.
4. **Controls:** Manual **"Run Now"**, **Pause / Resume**, **Edit**, **Delete**, and optional link to run history.
5. **Run history & output link:** Each execution links to its transcript/result (in Artha: `conversation_id` + `agent_run_id` + any created `action_drafts`).
6. **Failure handling & auto-pause:** Retry transient errors with backoff; surface clear error summaries; auto-pause after consecutive failures (e.g., 3 to 5) so broken tasks stop burning LLM quota.
7. **Notifications:** Notify via in-app bell and/or email when a digest is ready, drafts await review in Approvals, input is needed, or a task fails/auto-pauses.

---

## 4. Scheduling Infrastructure Evaluation for Artha

### 4.1 Live Constraints in Artha's Current Backend

Verified directly in `/home/passcape/Projects/AI/artha/backend/`:

- **Existing Postgres queue (`public.job_queue`):**
  - Migrations: `2026-12-22_164100_create_job_queue_and_draft_links.sql`, `2026-12-23_213454_add_progress_and_owner_to_job_queue.sql`, `2026-12-24_005225_allow_send_email_jobs.sql`, `2026-12-25_014600_add_gmail_inbox_sync.sql`.
  - `job_type` CHECK constraint currently allows only `('agent_run', 'execute_approved_action', 'send_email', 'sync_gmail')`. The same 4-value enum is validated in `backend/src/jobs/postgres-job-queue.ts`, `backend/src/jobs/job-queue.dto.ts`, and `backend/src/modules/background-jobs/background-jobs.service.ts`.
  - Uses `FOR UPDATE SKIP LOCKED`, partial poll index (`where status in ('queued', 'retrying')`), lease renewal heartbeat + expired-lease reclamation (`worker-runner.ts`), exponential backoff (`5s` base, `300s` cap), error scrubbing (`sanitizeJobError`), and a **table-wide `UNIQUE` `idempotency_key`**.
- **Existing in-worker scheduler precedent:**
  - `backend/src/jobs/worker.ts` already runs `startGmailSyncScheduler` (`GMAIL_SYNC_INTERVAL_MS = 10 * 60 * 1000`) inside the Bun worker process alongside `createWorkerRunner`, cleanly stopped on `SIGINT`/`SIGTERM`.
- **Agent run schema (`public.agent_runs`):**
  - `2026-12-22_164000_create_chat_agent_tables.sql` requires `conversation_id uuid not null references public.conversations(id) on delete cascade` and enforces `unique (user_id, idempotency_key)`.
  - `2026-12-25_054500_add_agent_run_waiting_input_status.sql` allows `status in ('queued', 'running', 'waiting_input', 'completed', 'failed', 'cancelled')`.
  - `2026-12-24_213500_add_chat_files_policies_and_modes.sql` adds `mode in ('plan', 'manual', 'auto', 'allow')` (default `'manual'`).
- **Critical HITL constraint in `draft-tool.ts`:**
  - `backend/src/modules/chat/tools/draft-tool.ts` lines 221-269 **auto-approve and execute** drafts via `decideWithOutbox` whenever `mode === 'allow'` OR (`mode === 'auto'` AND `policyRepo.isActionAllowed(...)` returns `true`) and `duplicate_warning === null`.
  - Only `mode === 'manual'` guarantees every `create_action_draft` call stops at `pending_review`, and `mode === 'plan'` disables `create_action_draft` entirely.
- **Skills binding:**
  - `backend/src/modules/chat/agent/run-orchestrator.helpers.ts` loads attached skills per message via `chat_message_skills` (`loadActiveSkillsForMessage`, capped at `MAX_SKILL_IDS_PER_MESSAGE = 3` and `MAX_TOTAL_SKILLS_CHARS = 4000` in `skills.dto.ts`).
- **Notifications channel constraint:**
  - `2026-12-22_230521_switch_notifications_channel_to_email.sql` sets `notifications.channel` check to `('in_app', 'email', 'both')` (not `telegram`).
- **Timezone convention:**
  - `backend/src/modules/dashboard/dashboard.service.ts` already uses `'Asia/Jakarta'` directly, and there is no persisted user/workspace timezone column yet.

### 4.2 Infrastructure Options Compared

| Option | Requires New Infra? | IANA Timezone Support | Multi-Worker Atomicity | Operational Trade-Off for Artha (Pre-Freeze) |
| :--- | :--- | :--- | :--- | :--- |
| **Postgres tick scheduler in `worker.ts` + existing `job_queue`** | **No** | Yes (via `croner` or `cron-parser` computing UTC `next_run_at`) | Yes (`FOR UPDATE SKIP LOCKED` + `UNIQUE idempotency_key`) | **Best fit for MVP.** Zero Redis, zero `pg_cron` extension config, reuses existing `agent_run` pipeline, transactional outbox, and `worker.ts` lifecycle |
| **BullMQ Job Schedulers (`upsertJobScheduler`)** | **Yes** (persistent Redis with `noeviction` + AOF) | Yes (`tz` IANA string verified in `bullmq@6.9.0` `repeat-options.d.ts`) | Yes (Redis Lua scripts) | Overkill before freeze; `bullmq@6.9.0` and `ioredis@6.2.0` are installed, but Artha deliberately deferred Redis in [chat-ai-agentic-architecture.md](chat-ai-agentic-architecture.md) |
| **Supabase `pg_cron`** | Extension enablement | Defaults to **UTC** (per-user TZ requires manual UTC offset math or custom SQL wrapper) | Single-instance-per-job; max ~8 concurrent jobs recommended by Supabase | Awkward for per-user dynamic IANA schedules, DST regions, pause/resume sync, and `cron.job_run_details` bloat (requires manual purge job). Useful later only as a DB-level cleanup cron or optional wake-up ping |

### 4.3 BullMQ v6 Verification (Installed Package)

Verified directly in `backend/node_modules/bullmq/dist/esm/classes/queue.d.ts` (line 211) and `backend/node_modules/bullmq/dist/esm/interfaces/repeat-options.d.ts`:
- `queue.upsertJobScheduler(jobSchedulerId, repeatOpts, jobTemplate)` replaces legacy repeatable jobs.
- `RepeatOptions` supports `pattern` (cron, mutually exclusive with `every`), `every` (ms), `tz` (IANA timezone string), `startDate`, `endDate`, `limit`, `offset`, and `immediately`.
- Legacy `utc: true` is replaced by `tz: 'UTC'` in v5+ / `cron-parser` v5.
- Official docs: `https://docs.bullmq.io/guide/jobs/repeatable`, `https://docs.bullmq.io/guide/job-schedulers` (`[unverified]` exact slug after v6 doc reorganization).

### 4.4 Supabase `pg_cron` Verification

- Standard 5-field Vixie cron syntax, minute-level precision (managed Supabase docs describe SQL scheduling and pairing with `pg_net` for HTTP/Edge Function triggers).
- Runs in **UTC** by default; changing `cron.timezone` requires self-hosted Postgres config (`postgresql.conf`).
- Only one instance of a named job executes at a time; Supabase recommends keeping concurrent cron jobs low (<= 8 for optimal DB load).
- `cron.job_run_details` is **not** auto-pruned and must be cleaned on a schedule.
- Source: `https://supabase.com/docs/guides/cron`.

### 4.5 Cron Expression & IANA Timezone Library Options (Bun / TypeScript)

| Library | Runtime & Deps | IANA Timezone & DST | API Shape for `next_run_at` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`croner`** (`Hexagon/croner`) | Bun >= 1.0, Node >= 18, Deno >= 2.0, zero dependencies | Native `timezone: 'Asia/Jakarta'` via `Intl.DateTimeFormat`; Vixie-aligned DST gap/fall-back handling | `new Cron(expr, { timezone, paused: true }).nextRun(fromDate)` | **Recommended for Artha.** Zero-dep, first-class Bun support, validates cron + computes `next_run_at` without registering in-memory timers when `paused: true` |
| **`cron-parser` v5** (`harrisiirak/cron-parser`) | Node/TS; already used transitively by BullMQ | `CronExpressionParser.parse(expr, { currentDate, tz })` | `interval.next().toDate()` | Solid alternative if preferring parity with BullMQ's parser; verify Bun compatibility and exact v5 patch version when installing |

- Sources: `https://github.com/Hexagon/croner`, `https://github.com/harrisiirak/cron-parser`.
- Remember: before installing either package, verify the exact version/types and log the new dependency in `docs/competition.md`.

---

## 5. How Scheduled Tasks Fit Artha's HITL Invariant

Artha's core safety guarantee is **no silent autonomous financial or external side effects**. Scheduled runs execute unattended, so they must obey stricter invariants than interactive chats:

1. **Force `mode` to `'plan'` or `'manual'` only:**
   - Reject `'auto'` and `'allow'` in scheduled task schemas, DB CHECK constraints, and the scheduler enqueue path.
   - `mode = 'plan'`: strictly read-only summary/digest (disables `create_action_draft` in `draft-tool.ts`).
   - `mode = 'manual'`: allowed to propose mutations via `create_action_draft`, which **always** lands as `pending_review` in `/approvals`.
   - Even if the workspace has `workspace_action_policies` rows for interactive chats, `mode = 'manual'` prevents `draft-tool.ts` from auto-approving during an unattended run.
2. **No silent external communication:** Scheduled tasks cannot bypass Approvals to call `send_email`; outbound emails only happen after a human approves the resulting `action_draft`.
3. **Unattended `ask_user` handling:** An unattended run cannot block on a live user reply. Append a short Level 0 rule for scheduled runs instructing the agent to document missing info in its final report (or create a `waiting_input` run + notification linking to `/chat?conversationId=...` so the user can reply later).
4. **Notification-first delivery:** When a scheduled run completes with new findings, drafts, or errors, create an in-app notification (and email when opted in via `preferences`) pointing to the run's conversation and/or `/approvals`.

---

## 6. Edge Cases, Reliability & Security Invariants

| Concern | Failure Mode Without Guard | Required Invariant for Artha |
| :--- | :--- | :--- |
| **Multi-worker duplicate ticks** | Two worker replicas both see `next_run_at <= now()` and double-run the same task | Claim due tasks in a single short SQL transaction with `FOR UPDATE SKIP LOCKED`, advance `next_run_at` atomically inside that same transaction, AND enforce deterministic `idempotency_key = 'scheduled_task:<task_id>:<scheduled_for_iso>'` on `scheduled_task_runs`, `agent_runs`, and `job_queue` |
| **Missed runs / downtime catch-up** | Server restarts after 6 hours offline and fires 6 missed hourly runs simultaneously (thundering herd + LLM bill spike) | **Skip missed slots and run at most once** if a single grace window applies (e.g., overdue within 1 hour -> execute 1 catch-up run; otherwise skip to the next future cron slot and record `status = 'skipped'`). Always advance `next_run_at` strictly into the future relative to `now()` |
| **Overlapping runs** | Slow LLM run takes 4 minutes on an aggressive schedule or manual "Run Now" collides with scheduled tick | **Skip-if-running overlap policy:** enforce partial unique index on `scheduled_task_runs (task_id) where status in ('queued', 'running')` (matching Artha's existing `idx_job_queue_active_sync_gmail` pattern) |
| **Timezone & DST** | Server runs in UTC; user in WIB expects `08:00` local time, or DST shifts in non-Indonesian IANA zones cause double/skipped runs | Store both `cron_expression` (or `interval` / `run_at`) and an explicit validated IANA `timezone` (default `'Asia/Jakarta'` WIB; offer `'Asia/Makassar'` WITA and `'Asia/Jayapura'` WIT presets plus valid IANA allowlist). Persist `next_run_at` as UTC `timestamptz`, recomputed on every create/edit/resume/claim |
| **Runaway cost & rate limits** | User creates 20 every-minute tasks and exhausts Groq/Gemini free-tier RPM/TPM | Enforce **minimum cadence** in MVP (e.g., hourly minimum `>= 60 min`; no per-minute schedules), **per-workspace active task cap** (e.g., `10` active tasks), and reuse `aiMaxSteps` (`<= 6`) + timeout (`60s`) on each scheduled `agent_run` |
| **Indirect prompt injection** | Unattended task reads a poisoned Gmail message or uploaded PDF and tries to fabricate a fake purchase draft or leak data | Existing Level 0/1/2 `<untrusted_data level="2">` fencing in `prompts.ts`, draft-only `mode in ('plan', 'manual')`, server-derived `user_id` + `workspace_id`, ownership checks on `product_id`/`contact_id`/`context_file_id`, and `escapeSkillPromptTags` for attached skills |
| **Repeated failure loop** | Expired Gmail token or broken LLM key fails every day indefinitely | Track `consecutive_failures`; reset to `0` on success; **auto-pause** (`status = 'paused'`) after `3` consecutive failures and send one notification explaining why |
| **Tenant isolation** | `getSupabaseAdmin()` bypasses RLS | Every repository query filters explicitly by both `user_id` and `workspace_id`; RLS enabled on new tables; `grant select, insert, update, delete ... to service_role;` and matching `revoke` in `-- @down` |
| **Orphaned context / chat deletion** | Deleting a conversation cascades away the task history or breaks future runs | Keep `scheduled_tasks` independent of any single conversation. Default to **fresh conversation per run** (referencing `scheduled_task_id` inside `conversations.metadata` or on `scheduled_task_runs` with `on delete set null`) |

---

## 7. Recommended Scoped Architecture for Artha Issue #57

### 7.1 Scope Split: MVP (Before `2027-01-06` Freeze) vs. Phase 2

| Capability | MVP (Before Freeze) | Phase 2 (Post-Freeze) |
| :--- | :--- | :--- |
| Trigger types | Time-based only: presets (`daily`, `weekdays`, `weekly`, `monthly`), `one_shot`, and validated 5-field cron (min cadence: hourly) | Event-based triggers (Gmail arrival, file upload, webhook POST with bearer token, low-stock threshold) |
| Run modes | `'plan'` (read-only digest) and `'manual'` (drafts go to `pending_review` Approvals) | Optional conditional alerting ("notify only if metric changed") |
| Context & skills | Prompt + up to `3` workspace skills (`MAX_SKILL_IDS_PER_MESSAGE`) + workspace tools (`read_*`, `read_file_context`, Gmail read-only) | Pinned file collections, multi-step chained workflows, reusable schedule templates |
| Conversation mode | Fresh conversation per run (clean digest, isolated from interactive chats) | Optional persistent thread per task |
| Execution engine | In-worker tick loop in `worker.ts` (every `60s`) enqueueing existing `agent_run` jobs | Dedicated scheduler service or BullMQ Job Schedulers if Redis is adopted |
| Notifications | In-app notification + optional email via existing `notifications` table | WhatsApp/Telegram channels or digest batching |
| Security guardrails | Force `plan`/`manual`, active cap (`10`/workspace), auto-pause after `3` consecutive failures, `FOR UPDATE SKIP LOCKED` + idempotency | Per-task cost budget cap, anomaly scoring, webhook signature verification |

### 7.2 Database Schema Sketch

Add one timestamped migration in `backend/src/db/migrations/` (with `-- @up` and `-- @down`, RLS, and `service_role` grants; no changes to `job_queue.job_type` needed because scheduled ticks reuse `'agent_run'`):

- **`public.scheduled_tasks`**
  - `id uuid primary key default gen_random_uuid()`
  - `user_id uuid not null references auth.users(id) on delete cascade`
  - `workspace_id uuid not null references public.workspaces(id) on delete cascade`
  - `name text not null` (2..80 chars)
  - `prompt text not null` (1..2000 chars)
  - `mode text not null default 'manual' check (mode in ('plan', 'manual'))`
  - `schedule_type text not null check (schedule_type in ('cron', 'one_shot'))`
  - `cron_expression text null` (required when `schedule_type = 'cron'`)
  - `run_at timestamptz null` (required when `schedule_type = 'one_shot'`)
  - `timezone text not null default 'Asia/Jakarta'` (validated IANA zone)
  - `skill_ids uuid[] not null default '{}'::uuid[]` (capped to `<= 3`, validated ownership on write and load)
  - `notify_on_complete boolean not null default true`
  - `notify_on_failure boolean not null default true`
  - `status text not null default 'paused' check (status in ('active', 'paused', 'completed'))` (start `paused` or allow explicit opt-in after test run)
  - `next_run_at timestamptz null`
  - `last_run_at timestamptz null`
  - `last_status text null check (last_status in ('queued', 'running', 'completed', 'waiting_input', 'failed', 'skipped'))`
  - `consecutive_failures integer not null default 0 check (consecutive_failures >= 0)`
  - `last_error text null`
  - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
  - Partial due-poll index: `on public.scheduled_tasks (next_run_at asc) where status = 'active' and next_run_at is not null`
  - Workspace list index: `on public.scheduled_tasks (workspace_id, user_id, created_at desc)`

- **`public.scheduled_task_runs`**
  - `id uuid primary key default gen_random_uuid()`
  - `task_id uuid not null references public.scheduled_tasks(id) on delete cascade`
  - `user_id uuid not null references auth.users(id) on delete cascade`
  - `workspace_id uuid not null references public.workspaces(id) on delete cascade`
  - `trigger_type text not null check (trigger_type in ('scheduled', 'manual'))`
  - `scheduled_for timestamptz not null`
  - `idempotency_key text not null unique` (`scheduled_task:<task_id>:<scheduled_for_iso>` or `scheduled_task_manual:<task_id>:<uuid>`)
  - `status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'waiting_input', 'failed', 'skipped'))`
  - `conversation_id uuid null references public.conversations(id) on delete set null`
  - `agent_run_id uuid null references public.agent_runs(id) on delete set null`
  - `error_message text null`
  - `started_at timestamptz null`, `completed_at timestamptz null`, `created_at timestamptz not null default now()`
  - Overlap guard index: `create unique index uq_scheduled_task_runs_active on public.scheduled_task_runs (task_id) where status in ('queued', 'running');`
  - History index: `on public.scheduled_task_runs (task_id, created_at desc)`

### 7.3 Backend Module & Worker Integration

- **New 6-file module:** `backend/src/modules/scheduled-tasks/` (`route`, `controller`, `service`, `request`, `dto`, `resource` + `scheduled-tasks.repository.ts` and `schedule-calculator.ts` helper wrapping `croner`).
- **API endpoints** (all behind `requireAuth` + workspace scoping, returning `{ success, message, data }`):
  - `GET /api/scheduled-tasks` (list with status/next run/last run summary)
  - `GET /api/scheduled-tasks/:id` (detail + recent run history)
  - `POST /api/scheduled-tasks` (validate cron/timezone/min-cadence/skill ownership/active cap; compute initial `next_run_at`)
  - `PATCH /api/scheduled-tasks/:id` (edit prompt, schedule, timezone, mode, skills, notifications; recompute `next_run_at`)
  - `POST /api/scheduled-tasks/:id/pause` and `POST /api/scheduled-tasks/:id/resume` (recompute future `next_run_at`, reset `consecutive_failures` on resume)
  - `POST /api/scheduled-tasks/:id/run-now` (respects overlap guard; enqueues immediate manual trigger with `trigger_type = 'manual'`)
  - `DELETE /api/scheduled-tasks/:id`
  - `GET /api/scheduled-tasks/:id/runs` (paginated run history linking to `conversation_id` and `agent_run_id`)
- **In-worker scheduler (`startScheduledTasksScheduler` in `backend/src/jobs/worker.ts`):**
  1. Follows the exact lifecycle precedent of `startGmailSyncScheduler` (polls every `60_000 ms`, guarded against overlapping ticks, cleared cleanly on `SIGINT`/`SIGTERM`).
  2. Claims due active tasks (`status = 'active' and next_run_at <= now()`) with `FOR UPDATE SKIP LOCKED` in batches (e.g., `limit 20`).
  3. Inside **one short ACID transaction** per claimed task:
     - Check overlap (skip and log `status = 'skipped'` if an active run exists).
     - Advance `next_run_at` to the next strictly future occurrence (or set `status = 'completed', next_run_at = null` for `one_shot`).
     - Apply catch-up rule: if `now() - scheduled_for > 60 min`, record `skipped` and do not enqueue.
     - Otherwise insert `conversations` (fresh run), `chat_messages` (role `'user'`, task prompt), `chat_message_skills` (task `skill_ids`), `agent_runs` (`status = 'queued'`, `mode = task.mode`), `scheduled_task_runs` (`status = 'queued'`), and `job_queue` (`job_type = 'agent_run'`, `idempotency_key = 'scheduled_task:<task_id>:<scheduled_for_iso>'`).
  4. **Run completion sync:** When `runAgentOrchestration` finishes (or fails) for a run linked to `scheduled_task_runs`, update `scheduled_task_runs.status`, update `scheduled_tasks.last_run_at` / `last_status` / `consecutive_failures` (auto-pause at `>= 3`), and insert a `notifications` row linking to `/chat?conversationId=...` or `/approvals`.
- **No `job_type` migration required:** Reusing `job_type = 'agent_run'` keeps `job_queue`, `worker-runner.ts`, and `background-jobs.service.ts` clean and unchanged.

### 7.4 Frontend Desktop & Mobile UX (Aligned to Artha Conventions)

- **Feature slice:** `frontend/src/features/scheduled-tasks/` matching sidebar entry `id: 'scheduled-tasks'`, path `/scheduled-tasks` in `frontend/src/config/navigation.ts` (keep `features:sync` alignment).
- **Primary copy in Bahasa Indonesia** (with foreign technical terms in *italic*, no em dashes, semantic tokens from `frontend/src/global.css`, `>= 44px` mobile touch targets, `cursor-pointer` / `cursor-not-allowed`, `focus-visible` outlines).
- **Views & flows:**
  - **Task list (`/scheduled-tasks`):** Responsive cards on mobile, compact table/cards on desktop. Each item shows name, human-readable schedule summary + TZ badge (`WIB`/`WITA`/`WIT`), mode badge (`Hanya Ringkasan` vs. `Draf Persetujuan`), status (`Aktif`/`Dijeda`/`Selesai`), next run, last run status, and quick actions (**Jalankan**, **Jeda/Aktifkan**, **Edit**, **Hapus**).
  - **Create / Edit drawer or modal:** Name, prompt, frequency preset (`Harian`, `Hari kerja`, `Mingguan`, `Bulanan`, `Sekali jalan`, `Kustom`), timezone selector (default `Asia/Jakarta`), mode toggle (`plan` vs. `manual`), optional skill picker (max 3, reusing `skills` data), and notification toggle. Preview the next 3 computed run times in local TZ before saving.
  - **Run history detail:** List past runs with timestamp, trigger (`Terjadwal` / `Manual`), status, error summary if failed, and deep links to **Buka Percakapan** (`/chat?conversationId=...`) and **Tinjau Draf** (`/approvals`) when drafts were created.
  - **Cross-links:**
    - **Notifications:** Clicking a scheduled-task notification navigates to the run's conversation or `/approvals`.
    - **Dashboard:** Optional lightweight summary card showing active scheduled task count and next upcoming run (if space permits before freeze).
