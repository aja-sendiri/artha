-- @up
alter table public.user_workspace_preferences
  drop constraint if exists chk_user_workspace_preferences_dashboard_layout_size;

alter table public.user_workspace_preferences
  add constraint chk_user_workspace_preferences_dashboard_layout_size
  check (dashboard_layout is null or pg_column_size(dashboard_layout) <= 16384);

create index if not exists idx_action_drafts_user_workspace_executed_at
  on public.action_drafts (user_id, workspace_id, executed_at desc)
  where status = 'executed';

-- @down
drop index if exists public.idx_action_drafts_user_workspace_executed_at;

alter table public.user_workspace_preferences
  drop constraint if exists chk_user_workspace_preferences_dashboard_layout_size;
