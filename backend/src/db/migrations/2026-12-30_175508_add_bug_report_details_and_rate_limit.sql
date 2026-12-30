-- @up
alter table public.bug_reports
  add column if not exists category text not null default 'other'
    check (category in ('ui', 'chat', 'email', 'sync', 'other')),
  add column if not exists page_url text
    check (page_url is null or length(page_url) <= 500),
  add column if not exists user_agent text
    check (user_agent is null or length(user_agent) <= 300),
  add column if not exists retry_count integer not null default 0
    check (retry_count >= 0);

drop index if exists public.idx_bug_reports_user_request;
create unique index if not exists idx_bug_reports_user_workspace_request
  on public.bug_reports (user_id, workspace_id, request_id);

-- @down
drop index if exists public.idx_bug_reports_user_workspace_request;
create unique index if not exists idx_bug_reports_user_request
  on public.bug_reports (user_id, request_id);
alter table public.bug_reports
  drop column if exists retry_count,
  drop column if exists user_agent,
  drop column if exists page_url,
  drop column if exists category;
