-- @up
alter table public.user_workspace_preferences
  add column if not exists dashboard_layout jsonb null;

alter table public.user_workspace_preferences
  drop constraint if exists chk_user_workspace_preferences_dashboard_layout_object;

alter table public.user_workspace_preferences
  add constraint chk_user_workspace_preferences_dashboard_layout_object
  check (dashboard_layout is null or jsonb_typeof(dashboard_layout) = 'object');

-- @down
alter table public.user_workspace_preferences
  drop constraint if exists chk_user_workspace_preferences_dashboard_layout_object;

alter table public.user_workspace_preferences
  drop column if exists dashboard_layout;
