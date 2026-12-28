-- @up
create table if not exists public.scheduled_tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid null references public.skills(id) on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 200),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  mode text not null default 'manual' check (mode in ('plan', 'manual')),
  schedule_type text not null check (schedule_type in ('once', 'interval', 'cron')),
  cron_expr text null check (cron_expr is null or char_length(cron_expr) between 9 and 100),
  interval_minutes integer null check (interval_minutes is null or interval_minutes >= 60),
  run_at timestamptz null,
  timezone text not null default 'Asia/Jakarta' check (char_length(timezone) between 1 and 64),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'error')),
  next_run_at timestamptz null,
  last_run_at timestamptz null,
  last_status text null check (
    last_status is null
    or last_status in ('queued', 'running', 'completed', 'failed', 'skipped', 'cancelled')
  ),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  max_failures integer not null default 3 check (max_failures between 1 and 10),
  notify_on_complete boolean not null default true,
  notify_on_failure boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_scheduled_tasks_schedule_shape check (
    (schedule_type = 'once' and run_at is not null and cron_expr is null and interval_minutes is null)
    or (schedule_type = 'interval' and interval_minutes is not null and cron_expr is null and run_at is null)
    or (schedule_type = 'cron' and cron_expr is not null and interval_minutes is null and run_at is null)
  )
);

create index if not exists idx_scheduled_tasks_due
  on public.scheduled_tasks (next_run_at)
  where status = 'active' and next_run_at is not null;

create index if not exists idx_scheduled_tasks_workspace_user
  on public.scheduled_tasks (workspace_id, user_id, updated_at desc);

drop trigger if exists trg_scheduled_tasks_updated_at on public.scheduled_tasks;
create trigger trg_scheduled_tasks_updated_at
  before update on public.scheduled_tasks
  for each row execute function public.set_updated_at();

alter table public.scheduled_tasks enable row level security;
revoke all on public.scheduled_tasks from public, anon, authenticated;
grant select, insert, update, delete on public.scheduled_tasks to service_role;

create table if not exists public.scheduled_task_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.scheduled_tasks(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_run_id uuid null references public.agent_runs(id) on delete set null,
  conversation_id uuid null references public.conversations(id) on delete set null,
  job_id uuid null references public.job_queue(id) on delete set null,
  trigger_type text not null check (trigger_type in ('scheduled', 'retry', 'run_now')),
  scheduled_for timestamptz null,
  status text not null default 'queued' check (
    status in ('queued', 'running', 'completed', 'failed', 'skipped', 'cancelled')
  ),
  drafts_created integer not null default 0 check (drafts_created >= 0),
  summary text null check (summary is null or char_length(summary) <= 1000),
  error_message text null,
  started_at timestamptz null,
  completed_at timestamptz null,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_scheduled_task_runs_slot
  on public.scheduled_task_runs (task_id, scheduled_for)
  where trigger_type = 'scheduled' and scheduled_for is not null;

create unique index if not exists uq_scheduled_task_runs_active
  on public.scheduled_task_runs (task_id)
  where status in ('queued', 'running');

create index if not exists idx_scheduled_task_runs_task_created
  on public.scheduled_task_runs (task_id, created_at desc);

create index if not exists idx_scheduled_task_runs_workspace_user
  on public.scheduled_task_runs (workspace_id, user_id, created_at desc);

alter table public.scheduled_task_runs enable row level security;
revoke all on public.scheduled_task_runs from public, anon, authenticated;
grant select, insert, update, delete on public.scheduled_task_runs to service_role;

-- @down
revoke select, insert, update, delete on public.scheduled_task_runs from service_role;
drop table if exists public.scheduled_task_runs;

revoke select, insert, update, delete on public.scheduled_tasks from service_role;
drop table if exists public.scheduled_tasks;
