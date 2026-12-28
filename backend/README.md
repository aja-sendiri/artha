# Artha Backend

Hono API server on Bun using the modular 6-file pattern and Supabase Postgres. Check [backend/package.json](package.json) for current dependency versions and scripts, and [../docs/backend.md](../docs/backend.md) for architecture contracts, gotchas, and testing conventions.

## Setup

```bash
cp .env.example .env
bun install
bun run migrate
bun run dev
```

Fill `backend/.env` before `bun run migrate`. Run `bun run worker` in a second terminal; without it, chat replies and approved drafts are not processed.

Default URL: `http://localhost:3000` (configurable via `PORT`).

## Environment Variables

Copy values into `backend/.env` (never commit `.env`):

| Key | Notes |
| :--- | :--- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Required. The service role key is server-only and bypasses RLS |
| `DATABASE_URL` | Required. Session pooler URI (port `5432`) for migrations, the job queue, and the worker |
| `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Required for Chat AI (`AI_BASE_URL` only for `openai-compatible`) |
| `AI_VISION_MODEL` | Optional, enables reading receipt images |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Optional, shared sender account for email jobs |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_ENCRYPTION_KEY` | Optional, needed to connect an owner's Gmail |

See [../docs/backend.md](../docs/backend.md#environment-variables) for every key, default, and range.

## Common Scripts

- Dev server with route watcher: `bun run dev`
- Job worker: `bun run worker`
- Demo user, workspace, and fictional products and contacts: `bun run seed` (needs `DATABASE_URL`; adds only missing demo rows, but resets the demo user's name and password). Set `SEED_TEST_EMAIL` and `SEED_TEST_PASSWORD` in `backend/.env` first: the default password is public in this repository
- Scaffold module(s): `bun run make:modules <name...> [--minimal] [--no-route] [--force]`
- Sync routes: `bun run routes:sync`
- Migrations: `bun run make:migration <name> [--create=<table>]`, `bun run migrate`, `bun run migrate:status`, `bun run migrate:rollback [--step=<n>]`, `bun run migrate:fresh [--force]`
- Verification: `bun run test && bun run typecheck && bun run build`

## References

- [../CODEBASE.md](../CODEBASE.md) - Repository overview and doc index
- [../docs/backend.md](../docs/backend.md) - 6-file module contract, auth/RLS gotchas, testing pattern
- [../docs/database.md](../docs/database.md) - Migrations, grants (`service_role`), RLS, Storage, Realtime
- [../docs/research/agent-stack-best-practices.md](../docs/research/agent-stack-best-practices.md) - AI/queue/document-parsing guidance
