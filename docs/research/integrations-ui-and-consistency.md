# Integrations UI Redesign & Consistency Standardization Research

Date: `2026-12-30`

Scope: Primary-source research supporting Artha's upcoming Integrations UI redesign, brand icon sourcing, Gmail live-read vs local DB sync evaluation, modern AI assistant connector UX patterns, and cross-page component/URL-state consistency. All repository facts were inspected directly against the live workspace on `2026-12-30`.

> **Method & verification note:** Official documentation pages were fetched directly where accessible, and web search grounding was used for JS-rendered or authenticated support centers (Anthropic Claude, OpenAI Help Center). In this subagent context, Context7 MCP tools were not declared as callable tools, so `shadcn/ui` and `nuqs` findings were verified directly against `ui.shadcn.com`, `nuqs.dev`, and Artha's installed `node_modules/` (`nuqs@2.10.3`, `lucide-react@1.94.0`). Claims depending on Google Cloud console settings or legal review are explicitly flagged.

---

## Executive Summary

1. **Brand icons (`simple-icons` vs `@iconify-json/logos` vs `lucide-react`):**
   - `lucide-react` v1.0 removed all trademarked brand icons (confirmed absent in Artha's installed `lucide-react@1.94.0`).
   - Both `simple-icons` (monochrome `24x24` paths, covers all 6 Google targets) and `@iconify-json/logos` / `gilbarbara/logos` (multi-color SVGs, **missing Google Docs and Google Sheets**) dedicate their *repository compilation* under `CC0-1.0`, **but neither grants trademark rights**.
   - Under Google's Brand Resource Center and Drive API branding rules, third-party apps may use unmodified official Google product icons strictly in context (buttons, integration rows, compatibility indicators) without altering/recoloring them, while keeping Artha's own brand more prominent and never implying endorsement.
2. **Gmail live reads vs `gmail_messages` background sync:**
   - Google's current Gmail API quota limit is **6,000 quota units/min/user** (1,200,000/min/project). An on-demand `list_gmail_messages(limit=10)` with `format=metadata` costs `5 + 10 * 20 = 205` units (**3.4%** of a user's 1-minute budget), and a single `read_gmail_message(full)` costs **60 units** (**1.0%**). By contrast, Artha's current `sync-gmail.ts` (`MAX_SYNC_MESSAGES = 25` at `format=full`) consumes **1,505 units** (**25.1%**) on initial/full sync before attachment downloads (`20` units each).
   - Moving AI tool reads to **on-demand live API calls** eliminates storing raw email bodies at rest in `gmail_messages`, improves data minimization and disconnect hygiene, and removes background sync drift. It does **not** eliminate `gmail.readonly` Restricted Scope or CASA AL1 requirements in public production (since data still passes through Artha's backend), so a public post-competition launch should evaluate Gmail MCP / billing rules taking effect on **February 1, 2027** and **April 1, 2027** (both after Tech League 2026 judging ends on `2027-01-30`).
3. **Modern AI assistant connector UX (Gemini, Claude, ChatGPT):**
   - All three converge on a scannable **catalog row / card** (brand icon, concise summary, connection status pill, primary Connect/Manage action) leading to a **detail view or side panel** with capability overview, example prompts, **per-tool permission tiers** (read-only vs confirmation/HITL vs blocked), account metadata, and disconnect controls.
   - This maps directly onto Artha's existing HITL (`action_drafts`) and policy model (`plan` / `manual` / `auto` / `allow`), while keeping Settings > Integrasi clean and scannable.
4. **`shadcn/ui` + `nuqs` consistency across Artha:**
   - Artha already ships `Sheet` (`radix-ui` Dialog primitive), `ListPagination`, `useListQueryState`, and `NuqsAdapter` from `nuqs/adapters/react-router/v8`.
   - Use **`Sheet`** (right-side overlay) for desktop connector detail panels and **`Sheet side="bottom"`** or **`Drawer`** (if mobile swipe-to-dismiss is desired) on small viewports.
   - Standardize list pagination and filters through Artha's existing `ListPagination` + `useListQueryState` (`history: 'replace'`, `shallow: true`, `clearOnDefault: true`, `debounce`) rather than introducing `@tanstack/react-table` unnecessarily before the `2027-01-06` code freeze.

---

## 1. Google / Workspace Brand Icons & Open-Source Icon Libraries

### 1.1 Google Official Brand & Product Icon Guidelines

Primary sources reviewed:
- Google Brand Resource Center (Products & Services): <https://about.google/brand-resource-center/products-and-services/>
- Google Brand Elements (`#product-icons`): <https://about.google/brand-resource-center/brand-elements/>
- Partner Marketing Hub (Trademark Guidelines & Product Co-Branding): <https://partnermarketinghub.withgoogle.com/brands/google/trademarks-and-terms/trademark-guidelines-for-proper-usage/> and <https://partnermarketinghub.withgoogle.com/brands/google/use-cases/product-co-branding/#referring-to-google-apis>
- Google Drive API Branding Guidelines: <https://developers.google.com/workspace/drive/api/guides/branding>
- Google Workspace Admin Help (internal branding context): <https://knowledge.workspace.google.com/admin>

**Allowed (specific to `developers.google.com/workspace/drive/api/guides/branding`):**
- Pre-approval is **not** required to use the Google Drive logo inside your app or marketing, subject to the Google Drive API Terms of Service (Google may still require modification or removal if usage violates guidelines).
- Inside the app, use the Google Drive logo:
  - As a button initiating an action with Google Drive (e.g., `"Save to Google Drive"` or selecting Drive files).
  - To indicate that a file is stored in Google Drive.
- Resizing is permitted without modifying other visual properties.
- Always refer to Google Drive by its full name inside the UI (e.g., `"Save to Google Drive"`).
- On marketing/website pages (not blogs/social media), mark the first reference with the trademark symbol (`Google Drive™`); subsequent references may say `Google Drive` or `Drive`.
- **Relative prominence:** If Artha's logo appears alongside a Google product logo, Artha's logo must be larger than the Google trademark.

**Forbidden / restricted across Google's brand guidelines:**
- Do **not** alter, distort, recolor, crop, rotate, add shadows/effects, or combine Google product icons with other graphic elements.
- Do **not** incorporate Google product names or icons into Artha's own app name, company logo, or domain.
- Do **not** imply official Google endorsement, sponsorship, or partnership.
- Do **not** display Google product icons out of context or use them on merchandise/promotional giveaways.
- Always use current product icon artwork (avoid legacy pre-2020 single-color/outdated versions).

> **Legal nuance to note for Artha:** The `drive/api/guides/branding` page explicitly waives pre-approval for the Drive logo, whereas Gmail, Sheets, Docs, and Calendar sit under broader Google Brand Resource Center / Partner Marketing Hub trademark rules (`about.google/brand-resource-center/`). For commercial or co-branded marketing beyond factual integration UI indicators, verify compliance or seek review through Partner Marketing Hub. Keep integration attribution clear and factual (e.g., `"Terhubung ke Google Drive"` / `"Tersedia untuk Gmail"`).

### 1.2 Open-Source Icon Library License & Coverage Comparison

| Library | License (Repo / Compilation) | Trademark Notice | Coverage of Google Targets (`Google`, `Gmail`, `Drive`, `Sheets`, `Docs`, `Calendar`) | Color Mode & Visual Fit | Installed in Artha? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`lucide-react`** (`v1.94.0`) | `ISC` ([LICENSE](https://raw.githubusercontent.com/lucide-icons/lucide/main/LICENSE)) | All trademarked brand icons **removed in v1.0** for legal, consistency, and maintenance reasons. Verified locally: `github.js`, `gmail.js`, `google.js`, `slack.js` do not exist in `node_modules/lucide-react/dist/esm/icons`. | **0 / 6** (generic UI icons only: `MailIcon`, `FileSpreadsheetIcon`, `CalendarIcon`). | Monochrome stroke (`24x24`). Ideal for UI chrome, **not** brand marks. | Yes (`^1.94.0`) |
| **`simple-icons`** (`v16.42.0` per Iconify metadata) | `CC0-1.0` ([LICENSE.md](https://raw.githubusercontent.com/simple-icons/simple-icons/develop/LICENSE.md)) | [DISCLAIMER.md](https://raw.githubusercontent.com/simple-icons/simple-icons/develop/DISCLAIMER.md) explicitly warns: *"Simple Icons is released under CC0 - though that doesn't mean to imply that all icons within the project are also CC0"* and *"Simple Icons cannot be held responsible for any legal activity raised by a brand... We ask that our users seek the correct permissions."* Links individual `guidelines` / `source` URLs where available. | **6 / 6**: `Google`, `Gmail`, `Google Calendar`, `Google Docs`, `Google Drive`, `Google Sheets` (verified in [`data/simple-icons.json`](https://raw.githubusercontent.com/simple-icons/simple-icons/develop/data/simple-icons.json); 3,480 icons total). | **Single-color paths** (`palette: false`, single brand hex like `EA4335` / `4285F4` / `34A853`). **Caveat:** recoloring Google's multi-color Workspace icons to monochrome diverges from official full-color product icon rules! | No |
| **`@iconify-json/logos`** (`gilbarbara/logos`) | `CC0-1.0` ([LICENSE.txt](https://raw.githubusercontent.com/gilbarbara/logos/master/LICENSE.txt)) | [README.md](https://raw.githubusercontent.com/gilbarbara/logos/main/README.md) states: *"All logos appearing on the site are the property of their respective owners."* `CC0-1.0` waives copyright in the curated repo files only, **not** third-party trademark rights. | **4 / 6** (verified via `https://api.iconify.design/collection?prefix=logos`): includes `google`, `google-icon`, `google-workspace`, `google-gmail-2020`, `google-drive-2020`, `google-calendar-2020`, `google-meet-2020`, `google-keep-2020`, `google-gemini-icon`, **but omits `google-docs` and `google-sheets`**. | **Multi-color** (`palette: true`, 2,093 icons total). Note: `*-2020` variants are the 2020q4 redesign, not necessarily future post-2025 refreshes. | No |
| **Unmodified Official Product Logo SVGs** (static local assets in `frontend/src/assets/brands/`) | Trademark of Google LLC (used nominatively under Drive branding / compatibility guidelines) | Subject directly to Google's Brand Resource Center & Drive API Terms. Cannot be bundled under an open-source license claim; attribute properly in `docs/competition.md`. | **6 / 6** when sourced from official Google brand resources (for reference, `simple-icons` itself cites `https://fonts.gstatic.com/s/i/productlogos/gmail_2020q4/v8/192px.svg` and `calendar_2020q4/v8/192px.svg` as upstream sources). | **Exact official multi-color artwork**, zero runtime CDN dependency, zero new npm package, crisp in light and dark modes (inside neutral surface container). | Recommended |

### 1.3 Recommendation for Artha

- **Do not** add a heavy icon dependency (`simple-icons` or `@iconify-json/logos`) right before the `2027-01-06` code freeze just to render 4 to 6 brand marks, especially since `simple-icons` is monochrome (clashes with Google's unmodified full-color product icon guidance) and `@iconify-json/logos` lacks Google Docs and Google Sheets.
- **Recommended approach:**
  1. Keep `lucide-react` strictly for generic UI chrome and non-branded/upcoming icons (`WebhookIcon`, `BellRingIcon`, `FolderOpenIcon`).
  2. Store **minimal, unmodified, full-color official product logo SVGs** (for Gmail, Google Drive, Google Sheets, Google Docs, and Google Calendar when added) locally under `frontend/src/assets/integrations/` (never hotlink third-party CDNs in production), rendered inside a clean rounded neutral frame (`bg-card` or `bg-background` with `border-border`) so contrast and legibility hold in both light and dark modes without recoloring the icon itself.
  3. Never modify icon colors/paths or combine them with Artha's mark, and log every external brand asset plus its upstream source and trademark disclaimer in `docs/competition.md` (Section 6C).
  4. Verify whether Google Workspace's latest product icon refresh (after `2020q4`) applies to any selected logo before finalizing assets. `[verify in Google Brand Resource Center]`

---

## 2. Gmail API Live On-Demand Read vs Local DB Sync (`gmail_messages`)

### 2.1 Official Gmail API Quota Limits & Method Costs (Verified `2026-12-30`)

Primary source: <https://developers.google.com/workspace/gmail/api/guides/quotas> (note: legacy `/reference/quota` redirects here).

**Rate-limit quotas (REST API vs MCP server):**

| Limit Type | Gmail REST API | Gmail MCP Server (GA) |
| :--- | :--- | :--- |
| Per minute, per project | **1,200,000 quota units** | **1,200,000 query cost units** |
| Per minute, per user, per project | **6,000 quota units** | **15,000 query cost units** |
| Per day, per project (Standard Tier) | N/A (bucketed under Scaled Tier) | **5,000 requests/day** |

Exceeding per-minute rate limits returns HTTP **`403`** (`User rate limit exceeded`) or **`429`**, requiring exponential backoff with jitter. Non-billed responses (`304`, `4xx`, `5xx`) still count toward 1-minute rate limits.

**Per-method REST API quota costs & billing tier buckets:**

| Method | Quota Units | Billing Tier Bucket | Notes |
| :--- | :--- | :--- | :--- |
| `history.list` | **2** | Light | Incremental changes after `startHistoryId`. Returns HTTP `404` when `startHistoryId` expires (typically valid >= 1 week, sometimes only hours). |
| `messages.list` | **5** | Light | Returns message IDs & thread IDs only (supports Gmail search query `q`!). |
| `messages.get` (`format=metadata` or `minimal`) | **20** | Medium | Headers/snippet only; **3x cheaper** than `full`/`raw`. |
| `messages.get` (`format=full`, `raw`, or `html`) | **60** | Medium | Full message body and MIME tree. |
| `messages.attachments.get` | **20** | Medium | Downloads raw attachment bytes. |
| `messages.send` | **100** | Medium | Already used for HITL-approved outbound emails. |

> **Important 2027 platform policy update (from Google's official quotas page):**
> - **As of May 1, 2026**, Gmail, Calendar, and Drive APIs adopted updated usage quotas and billing tier buckets (`Light`, `Medium`, `Premium`).
> - **Starting February 1, 2027:** *"External AI agents or similar access tools calling Google Workspace data must use Google Workspace MCP servers or `gwscli`. Internal agentic use cases aren't required to use MCP and can choose to use REST APIs, MCP servers, or `gwscli`."*
> - **Starting April 1, 2027:** Standard Tier limits and Scaled Tier billing apply across all projects. Scaled Tier Gmail API daily no-charge allowances (HTTP 2xx responses, per billing account, resetting midnight PT): **70,000,000 Light**, **10,000,000 Medium**, and **1,000,000 Premium** requests/day. Scaled Tier **Gmail MCP server** usage has **0 daily no-charge allowance** (billed from the first HTTP 2xx request).
> - **Competition timeline:** Tech League 2026 code freeze is **`2027-01-06 23:59 WIB`** and awards are **`2027-01-30`** (both **before** Feb 1 and Apr 1, 2027). Flag MCP/billing migration strictly as a post-competition roadmap item.

### 2.2 Synchronization Mechanics (`history.list`) vs Ephemeral Live Reads

Primary sources:
- Synchronizing clients with Gmail: <https://developers.google.com/workspace/gmail/api/guides/sync>
- `users.history.list` REST reference: <https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list>

Current Artha implementation (verified in live workspace):
- Table `public.gmail_messages` & `public.gmail_attachments` (`backend/src/db/migrations/2026-12-25_014600_add_gmail_inbox_sync.sql`) store full `sender`, `subject`, `snippet`, `body_text`, and extracted attachment metadata in Postgres (RLS enabled, `service_role`-only).
- `backend/src/modules/chat/tools/gmail-tools.ts` sets `SYNC_STALE_MS = 10 * 60 * 1000` (10 min): `list_gmail_messages` reads Postgres and lazily enqueues a `sync_gmail` background job when stale.
- `backend/src/jobs/handlers/sync-gmail.ts` caps `MAX_SYNC_MESSAGES = 25` per sync cycle using `fetchGmailMessageIds`, `fetchGmailMessageDetail`, and `fetchGmailAttachmentBytes` (`backend/src/lib/gmail-api.ts`, `GMAIL_TIMEOUT_MS = 15_000`).

### 2.3 Side-by-Side Quota, Latency, Architecture & Privacy Comparison

| Dimension | On-Demand Live Read (`list_gmail_messages` / `read_gmail_message`) | Periodic 10-Min Sync + Postgres (`gmail_messages`) |
| :--- | :--- | :--- |
| **Quota cost: `list` (10 items)** | `messages.list` (5) + `10 * messages.get(metadata)` (200) = **205 units** (**3.4%** of 6,000/min/user; ~29 calls/min/user). | **0 units** at read time; **1,505 units** (**25.1%** of 6,000/min/user) per 25-msg full sync (`5 + 25 * 60`), or `2 + 60 * N_new` via `history.list`. |
| **Quota cost: `read` (1 full email)** | `1 * messages.get(full)` = **60 units** (**1.0%** of 6,000/min/user; 100 full reads/min/user). Attachment = +20 units. | **0 units** at read time (already copied into Postgres). |
| **Search freshness & accuracy** | **Real-time** against Gmail's native search index (`q` parameter searches the entire mailbox, not only the last 25 synced rows!). | Up to 10+ minutes stale; limited to rows already synced into `gmail_messages` (`MAX_SYNC_MESSAGES = 25` per cycle). |
| **Tool call latency** | Higher (~300 ms to ~2 s per `list` batch with parallel `metadata` gets; single `get` ~200-500 ms; bounded by 15s timeout). | Very low (single-digit to tens of ms Postgres query). |
| **Failure modes & ops complexity** | Transient `429`/`403`/`5xx` and token refresh failures surface directly in tool response (mitigate with bounded retries + clear error message). **No** background worker, **no** `historyId` 404 recovery, **no** stale sync state. | Requires `sync_gmail` BullMQ/Postgres job, unique active index, `last_history_id` 404 full-resync fallback, `last_sync_error` UI, and deletion sync (deleted emails stay in Postgres unless cleaned up!). |
| **Data minimization & privacy** | **Strong:** Email bodies are read ephemerally into context for the active turn only (wrapped in `<untrusted_data level="2">`) and **not persisted** in `gmail_messages`. Disconnecting Gmail immediately halts access with zero lingering email copies. | **Weak:** Stores plaintext email bodies (`body_text`) at rest in Postgres across all synced messages, increasing breach blast radius, GDPR/PDP deletion duties, and stale-copy risk after user deletes email in Gmail or disconnects. |
| **Google API Limited Use & CASA impact** | Aligns strongly with Google's *minimum necessary data* principle ([User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)). **Important:** Still requires `gmail.readonly` (Restricted) and **still** triggers CASA AL1/Tier 2 in public production because data traverses Artha's backend server (only strictly client-side apps are exempt). | Same `gmail.readonly` + CASA AL1 requirement, **plus** heavier storage-at-rest security questionnaire controls (encryption, retention, deletion propagation, backup purge). |
| **Attachment extraction into `context_files`** | Must be **explicit / user-initiated** (e.g., clicking "Impor ke Files" in UI or approving an import tool), preventing silent storage of unwanted/malicious attachments. | Automatic extraction during background sync (already has SHA-256 dedupe, but stores attachments silently unless toggled off). |
| **Competition (`Tech League 2026`) impact** | Easier to defend under judging questions on privacy, architecture simplicity, real-time freshness, and *data minimization* (especially alongside `docs/competition.md`'s synthetic-data and Gemini Free Tier privacy notes). | Stronger if judging demo relies on instant offline-tolerant inbox search or zero-latency browsing of pre-synced mock emails, **provided** you explain retention/disconnect cleanup clearly. |

### 2.4 Recommendation for Gmail Architecture

- **For AI agent tools (`list_gmail_messages`, `read_gmail_message`):** Prefer **on-demand live reads** using `messages.list` + parallel `messages.get(format=metadata)` (with strict `limit` cap, e.g., `<= 15`, and bounded timeout) for listing/searching, and `messages.get(format=full)` only for the specific message ID the agent chooses to read. Keep `wrapUntrustedLevel2Data('gmail', ...)` strictly enforced on both.
- **For Inbox UI & attachments:** Only keep `gmail_messages` sync if Artha requires persistent offline browsing or automatic background attachment ingestion into `context_files`. Otherwise, simplify to live-read endpoints + explicit "Impor lampiran ke Files" action so no full email bodies remain persisted at rest after disconnect.
- **Do not** ignore the **Google Limited Use** mandate: never use Gmail data to train generalized AI models, never send real Gmail content to Gemini Free Tier (`docs/competition.md`), and explicitly disclose Gmail access and non-storage (if live-read) in Artha's Settings detail panel and privacy policy.

---

## 3. Modern AI Assistant Integrations / Connectors UX Patterns

Primary sources reviewed:
- Google Gemini Connected Apps Help: <https://support.google.com/gemini/answer/13695044>
- OpenAI Developers (Plugins / Apps SDK UX guidelines): <https://developers.openai.com/plugins/plan/use-case> and <https://developers.openai.com/apps-sdk/concepts/ux-principles>
- Anthropic Claude Connectors / Help Center (verified via search grounding; `support.claude.com` & `claude.com/connectors` dynamic pages): Connectors Directory, Custom Connectors, and per-tool permissions (`Always allow`, `Needs approval` / `Always ask`, `Blocked`).

> **Note on dynamic vendor docs:** Anthropic and OpenAI renamed and evolved connector UI labels across 2025-2026 (e.g., Gemini `Extensions` -> `Connected Apps`; ChatGPT `Connectors` -> `Apps` / `Plugins Directory`; Claude `Settings > Connectors` / `Customize > Connectors`). The table below summarizes the **consistent structural contract** documented across all three official ecosystems.

### 3.1 Cross-Platform Comparison of Catalog & Detail Patterns

| UX Element | Google Gemini (`Connected Apps`) | Anthropic Claude (`Connectors`) | OpenAI ChatGPT (`Apps / Plugins`) | Pattern Takeaway for Artha |
| :--- | :--- | :--- | :--- | :--- |
| **Entry & discovery** | Settings > Connected Apps grouped by suite (e.g., Google Workspace bundles Gmail, Drive, Docs, Calendar, Keep, Tasks). | Sidebar `Customize > Connectors` (or `Settings > Connectors`) with a browsable Connectors Directory + Custom Connectors. | Sidebar `Plugins / Apps` Directory + `Settings > Apps` account management. | Group available vs upcoming connectors cleanly in `Settings > Integrasi`. Avoid burying actions inside huge stacked settings cards. |
| **Catalog row / card** | Icon, app name, short 1-line summary, enable/disable toggle. | Icon, connector name, short description, verification/source badge, status indicator, Connect/Configure button. | Icon, app name, concise capability description, connection state, primary CTA. | Use uniform **compact catalog rows or cards**: Brand icon + Name + 1-line summary + Status Pill + Connect/Manage CTA; click row to open detail view. |
| **Status indicators** | On / Off toggle + prerequisite hints (e.g., Activity must be on, admin restriction). | Connected / Not connected / Needs reconnect / Blocked by org admin. | Connected / Action required / Admin-managed. | Keep status pills semantic and standardized (`Terhubung`, `Perlu hubungkan ulang`, `Belum terhubung`, `Segera hadir`). |
| **Detail view / drawer** | Capability summary + service-level explanation + `@` mention instructions. | Full description, **per-tool permission list**, account/auth metadata, Connect/Disconnect button. | Overview, **account scope**, **permission level selector**, and supported prompt/workflow guidance. | Clicking any connector row opens a **detail `Sheet`** (right-side on desktop, full/bottom on mobile) containing every section below. |
| **Example / "Try it" prompts** | Explicit `@Google Drive` / `@Gmail` keyword prompt examples (recommends keywords over pasting full URLs). | Natural language usage guidance inside directory/tool context. | Role/workflow prompt frameworks (`@app-name` or `+` tool menu). | Include 2-3 clickable **"Coba di Chat"** prompt chips that navigate to `/chat` with a prefilled starter prompt (synthetic SMB tasks like checking supplier invoices or appending Sheet rows). |
| **Tools & permissions list** | Toggle per suite/app; Workspace admin gates. | Explicit **per-tool** states: `Always allow`, `Needs approval` (`Always ask`), `Blocked`. | Explicit **tier** selector: `Always ask`, `Allow read-only tools`, `Allow low-risk tools`, `Allow all tools`. | Show an explicit **Read vs Write (HITL)** breakdown: Read tools labeled `Baca otomatis (hanya-baca)`, Write/Send tools labeled `Perlu persetujuan (HITL)`. Maps honestly to Artha's real `action_drafts` enforcement! |
| **Metadata & lifecycle** | Account consistency note, disconnect/toggle off anytime, source citation links in responses. | Auth account identity, verification badge (`Verified` / `Community`), MCP endpoint metadata, Disconnect/Revoke. | Connected account email, workspace vs personal scope, Disconnect. | Display connected email, granted scopes in plain Bahasa Indonesia (no raw OAuth URIs as primary text), last sync/check timestamp, workspace binding, and destructive `Putuskan koneksi` behind confirmation dialog. |

### 3.2 Recommended Detail `Sheet` Anatomy for Artha (`Settings > Integrasi`)

1. **Header:** Unmodified brand logo (in neutral rounded tile) + Connector Name + Status `Badge` + 1-line description + primary CTA (`Hubungkan` / `Hubungkan ulang` / `Atur koneksi`).
2. **Account & Metadata Bar** (when connected): Connected email, data-handling note (e.g., `"Hanya mengakses file yang Anda pilih lewat Google Picker"` or `"Email dibaca saat diminta dan tidak disimpan permanen"` if live-read), last synced/checked time, error `Alert` if `needs_reconnect`.
3. **Capabilities ("Yang bisa dilakukan"):** 3-4 concise bullet points in plain Bahasa Indonesia.
4. **"Coba di Chat" Example Prompts:** 2-3 actionable prompt cards/buttons using synthetic UMKM scenarios (click opens `/chat` with prefilled composer query).
5. **Tools & Permissions ("Daftar Alat & Izin"):** Clear table/list grouping tools into:
   - `Hanya-baca` (e.g., `list_gmail_messages`, `read_gmail_message`, `read_google_sheet`)
   - `Wajib persetujuan (HITL)` (e.g., `gmail_send_email`, `google_sheet_append_rows`, `google_doc_create`)
6. **Configuration (connector-specific):** E.g., Drive picker shortcut link to `/files`, Gmail attachment workspace selector (or sync toggle while sync exists).
7. **Danger Zone / Footer:** `Putuskan koneksi` button opening `ConfirmActionDialog` (never disconnect on a single accidental click).

---

## 4. `shadcn/ui` Overlay/Table/Pagination & `nuqs` URL-State Best Practices

### 4.1 `shadcn/ui` Primitives (Radix Variant)

Primary sources verified (`2026-12-30`):
- Sheet: <https://ui.shadcn.com/docs/components/radix/sheet>
- Drawer: <https://ui.shadcn.com/docs/components/radix/drawer>
- Data Table: <https://ui.shadcn.com/docs/components/radix/data-table>
- Pagination: <https://ui.shadcn.com/docs/components/radix/pagination>

Artha codebase status verified:
- Uses `radix-ui@^1.9.1` (`frontend/package.json`) and `shadcn@^4.24.1` CLI.
- **Already installed:** `frontend/src/components/ui/sheet.tsx` (wraps `Dialog as SheetPrimitive` from `radix-ui`, supports `side: "top" | "right" | "bottom" | "left"`, built-in `SheetOverlay`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription`, close button with `sr-only`).
- **Already installed:** `frontend/src/components/custom/list-pagination.tsx` (handles Indonesian number formatting, range display `1-20 dari N`, page-size `Select`, responsive mobile/desktop layout, `min-h-11` mobile tap targets, and `DEFAULT_PAGINATION_MAX_OFFSET = 10_000`).
- **Not installed:** `drawer.tsx`, `table.tsx`, `pagination.tsx`, and `@tanstack/react-table`.

**When to choose `Sheet` vs `Drawer` vs `Dialog`:**
- **`Sheet` (`side="right"` on desktop, full/bottom on mobile):** Best for **inspector/detail panels** (like clicking an Integration row to inspect capabilities, tools, permissions, and disconnect), where users expect to scan back to the catalog list behind the overlay, get built-in Radix focus trap + `Escape` dismissal + `aria-labelledby`/`aria-describedby` (`SheetTitle` + `SheetDescription`). **Zero new dependencies needed in Artha.**
- **`Drawer`:** Best when mobile touch **swipe-to-dismiss** gestures on a bottom sheet are essential. Skip adding a new drawer dependency unless mobile gesture UX is explicitly required before code freeze.
- **`Dialog` / `AlertDialog`:** Reserve for short blocking decisions (like `ConfirmActionDialog` before disconnecting Gmail/Workspace or destructive edits). Avoid stuffing multi-section integration details into a centered modal.

**Data Table & Pagination guidance:**
- `shadcn/ui`'s Data Table guide recommends composing `<Table />` primitives with `@tanstack/react-table` (`useReactTable` + `getCoreRowModel()` + `getPaginationRowModel()`) only when a feature needs client-side/headless sorting, column visibility, row selection, or complex data grids.
- **Consistency recommendation for Artha:** Existing feature lists (`approvals`, `files`, `inventory`, `notifications`, `skills`, `settings` audit logs) use **server-paginated API queries** with **`ListPagination`** (`frontend/src/components/custom/list-pagination.tsx`) and **`useListQueryState`** (`frontend/src/lib/url-state/useListQueryState.ts`). Do **not** mix `@tanstack/react-table` with `ListPagination` unless a view genuinely needs multi-column table sorting/visibility; keep one unified pagination footer (`ListPagination`), one unified empty/loading/error card pattern, and one unified `PageHeader` + `DataTabs` shell across all pages.
- For **Integrations catalog** (currently 2 active + 2 upcoming connectors, expandable later), a **clean catalog list / grid with row click -> `Sheet`** is superior to a spreadsheet-style `DataTable` (which wastes horizontal space and degrades on mobile).

### 4.2 `nuqs` v2.10.3 Best Practices (React Router v8)

Primary sources verified (`2026-12-30`):
- Adapters: <https://nuqs.dev/docs/adapters>
- Options: <https://nuqs.dev/docs/options>
- Artha local package: `frontend/node_modules/nuqs/package.json` (`2.10.3`, exports `nuqs/adapters/react-router/v8`), `frontend/src/main.tsx`, `frontend/src/lib/url-state/useListQueryState.ts`, `frontend/src/lib/url-state/parsers.ts`.

Verified best practices & Artha alignment:
1. **Adapter (`NuqsAdapter`):** Artha already correctly wraps the app with `NuqsAdapter` from `nuqs/adapters/react-router/v8`.
2. **Deep-linkable detail `Sheet` state (`?connector=gmail`):**
   - Drive the open connector detail `Sheet` via `useQueryState('connector', parseAsStringLiteral(CONNECTOR_IDS).withOptions({ history: 'push', shallow: true, clearOnDefault: true }))` so users can **share/bookmark** a specific integration drawer AND press the browser **Back** button to close the `Sheet` naturally without losing the `tab=integrasi` URL param.
   - Wait: use `history: 'replace'` (already Artha's default in `useListQueryState`) for **search, filter, sort, and page-size** changes so typing/filtering never pollutes browser history.
3. **`clearOnDefault: true` (v2 default):** In `nuqs@2.x`, `clearOnDefault` defaults to `true`, keeping default URLs clean (e.g., `/settings?tab=integrasi` without `&page=1&limit=20&connector=`).
4. **Atomic multi-key updates (`useQueryStates`):** Update filter + page reset in a **single** `setStates({ filter: next, page: 1 })` call (as `withPageReset()` in `useListQueryState.ts` already does) rather than two separate `useQueryState` setters, preventing race conditions and redundant URL updates.
5. **`shallow: true` & `useOptimisticSearchParams`:** Artha uses `shallow: true` (client-first SPA updates without triggering React Router route loaders). Whenever another component reads search params outside `useQueryState` while `shallow: true` updates are in flight, use `useOptimisticSearchParams` from `nuqs/adapters/react-router/v8` (already used across Artha's `approvals`, `chat`, `auth`, and `PublicOnlyRoute`).
6. **Debouncing (`limitUrlUpdates: debounce(...)`):** Artha already uses `limitUrlUpdates: shouldFlush ? undefined : debounce(debounceMs)` (`DEFAULT_SEARCH_DEBOUNCE_MS = 500`) to throttle history writes during search typing while flushing immediately on clear.
7. **Legacy tab redirects/aliases:** Keep backward compatibility for `?tab=email` -> `'integrasi'` (`settings.page.tsx`), or migrate smoothly if `?tab=email&connector=gmail` should auto-open the Gmail detail `Sheet`.

Example pattern (matches Artha conventions, `tab` + `connector` in URL):

```tsx
const CONNECTOR_IDS = ['google-workspace', 'gmail', 'google-calendar'] as const;

const connectorParser = parseAsStringLiteral(CONNECTOR_IDS).withOptions({
  history: 'push',
  shallow: true,
  clearOnDefault: true,
});
const [activeConnector, setActiveConnector] = useQueryState('connector', connectorParser);
```

---

## 5. Open Decisions Before Implementation

1. **Brand SVG asset source:** Confirm whether to add unmodified full-color official Google SVGs locally under `frontend/src/assets/integrations/` (recommended) and update `docs/competition.md` Section 6C with upstream links + trademark attribution.
2. **Gmail sync sunset vs retain:** Decide before `2027-01-06` code freeze whether to switch `list_gmail_messages` / `read_gmail_message` to **ephemeral live Gmail API calls** (minimizing data at rest, ~205 units/list and 60 units/read) and remove/make optional `gmail_messages` body storage, or keep `gmail_messages` frozen for demo stability and schedule live-read refactor post-freeze.
3. **Catalog layout scope:** Confirm whether `Settings > Integrasi` switches from large stacked cards (`GoogleWorkspaceSettingsSection`, `GmailSettingsSection`) to compact catalog rows opening a right-side `Sheet` (desktop) / full-width `Sheet` (mobile), keeping `gmail_inbox` either inside the Gmail `Sheet`/sub-view or replaced by live-read preview.
4. **Cross-page consistency target list:** Audit pages currently diverging from `PageHeader` + `DataTabs` + `useListQueryState` + `ListPagination` + semantic `StatusBadge` tokens before UI PRs.
5. **Post-competition Google MCP / billing review:** Before **February 1, 2027** (external AI agent MCP requirement) and **April 1, 2027** (Scaled Tier billing), verify whether Artha qualifies as an internal vs external AI agent under Google's Workspace API tier policy and evaluate Google's official Workspace MCP servers.

---

## 6. Primary Source Index

- Google Brand Resource Center (Products & Services): <https://about.google/brand-resource-center/products-and-services/>
- Google Brand Elements (`#product-icons`): <https://about.google/brand-resource-center/brand-elements/>
- Google Partner Marketing Hub (Trademark Guidelines): <https://partnermarketinghub.withgoogle.com/brands/google/trademarks-and-terms/trademark-guidelines-for-proper-usage/>
- Google Partner Marketing Hub (Product Co-Branding & APIs): <https://partnermarketinghub.withgoogle.com/brands/google/use-cases/product-co-branding/#referring-to-google-apis>
- Google Drive API Branding Guidelines: <https://developers.google.com/workspace/drive/api/guides/branding>
- Simple Icons `LICENSE.md` (`CC0-1.0`): <https://raw.githubusercontent.com/simple-icons/simple-icons/develop/LICENSE.md>
- Simple Icons `DISCLAIMER.md` (Trademarks & Brand Guidelines): <https://raw.githubusercontent.com/simple-icons/simple-icons/develop/DISCLAIMER.md>
- Simple Icons Metadata (`data/simple-icons.json`): <https://raw.githubusercontent.com/simple-icons/simple-icons/develop/data/simple-icons.json>
- `gilbarbara/logos` `LICENSE.txt` (`CC0-1.0`): <https://raw.githubusercontent.com/gilbarbara/logos/master/LICENSE.txt>
- `gilbarbara/logos` `README.md`: <https://raw.githubusercontent.com/gilbarbara/logos/main/README.md>
- Iconify Collections Registry (`collections.json`): <https://raw.githubusercontent.com/iconify/icon-sets/master/collections.json>
- Iconify `logos` Collection Index: <https://api.iconify.design/collection?prefix=logos>
- Lucide `LICENSE` (`ISC`): <https://raw.githubusercontent.com/lucide-icons/lucide/main/LICENSE>
- Lucide v1.0 Brand Icons Removal Docs (via `lucide.dev` search grounding): <https://lucide.dev/> and <https://github.com/lucide-icons/lucide/releases/tag/1.0.0>
- Gmail API & MCP Server Quotas (updated May 2026, Feb/Apr 2027 notices): <https://developers.google.com/workspace/gmail/api/guides/quotas>
- Gmail API Synchronization Guide: <https://developers.google.com/workspace/gmail/api/guides/sync>
- Gmail API `users.history.list` Reference: <https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list>
- Google API Services User Data Policy (Limited Use & Data Minimization): <https://developers.google.com/terms/api-services-user-data-policy>
- Google Gemini Connected Apps Help: <https://support.google.com/gemini/answer/13695044>
- OpenAI Plugins / Apps SDK UX Docs: <https://developers.openai.com/plugins/plan/use-case> and <https://developers.openai.com/apps-sdk/concepts/ux-principles>
- `shadcn/ui` Radix Components (`sheet`, `drawer`, `data-table`, `pagination`): <https://ui.shadcn.com/docs/components/radix/sheet>, <https://ui.shadcn.com/docs/components/radix/drawer>, <https://ui.shadcn.com/docs/components/radix/data-table>, <https://ui.shadcn.com/docs/components/radix/pagination>
- `nuqs` Documentation (`adapters`, `options`): <https://nuqs.dev/docs/adapters>, <https://nuqs.dev/docs/options>
- Artha internal references: [docs/research/google-workspace-integrations.md](google-workspace-integrations.md), [docs/competition.md](../competition.md), [frontend/package.json](../../frontend/package.json), [backend/src/modules/chat/tools/gmail-tools.ts](../../backend/src/modules/chat/tools/gmail-tools.ts), [backend/src/jobs/handlers/sync-gmail.ts](../../backend/src/jobs/handlers/sync-gmail.ts), [frontend/src/components/ui/sheet.tsx](../../frontend/src/components/ui/sheet.tsx), [frontend/src/components/custom/list-pagination.tsx](../../frontend/src/components/custom/list-pagination.tsx), [frontend/src/lib/url-state/useListQueryState.ts](../../frontend/src/lib/url-state/useListQueryState.ts).
