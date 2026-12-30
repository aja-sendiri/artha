-- @up
create sequence if not exists public.bug_report_code_seq start with 1 increment by 1;

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  code text not null unique default ('BUG-' || lpad(nextval('public.bug_report_code_seq')::text, 5, '0')),
  title text not null check (length(trim(title)) between 3 and 120),
  description text not null check (length(trim(description)) between 10 and 4000),
  status text not null default 'queued' check (status in ('queued', 'syncing', 'synced', 'failed')),
  request_id text not null,
  github_issue_number integer,
  github_issue_url text,
  error_message text,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bug_reports_user_created
  on public.bug_reports (user_id, created_at desc);

create unique index if not exists idx_bug_reports_user_request
  on public.bug_reports (user_id, request_id);

drop trigger if exists trg_bug_reports_updated_at on public.bug_reports;
create trigger trg_bug_reports_updated_at
  before update on public.bug_reports
  for each row execute function public.set_updated_at();

alter table public.bug_reports enable row level security;
revoke all on public.bug_reports from public, anon, authenticated;
grant select, insert, update, delete on public.bug_reports to service_role;

-- @down
revoke select, insert, update, delete on public.bug_reports from service_role;
drop index if exists public.idx_bug_reports_user_request;
drop index if exists public.idx_bug_reports_user_created;
drop table if exists public.bug_reports;
drop sequence if exists public.bug_report_code_seq;
