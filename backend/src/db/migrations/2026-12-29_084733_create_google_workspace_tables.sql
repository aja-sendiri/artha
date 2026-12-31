-- @up
create table if not exists public.google_workspace_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  refresh_token_encrypted text not null,
  granted_scopes text[] not null default '{}'::text[],
  target_workspace_id uuid null references public.workspaces(id) on delete set null,
  needs_reconnect boolean not null default false,
  last_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_google_workspace_connections_updated_at on public.google_workspace_connections;
create trigger trg_google_workspace_connections_updated_at
  before update on public.google_workspace_connections
  for each row execute function public.set_updated_at();

alter table public.google_workspace_connections enable row level security;
revoke all on public.google_workspace_connections from public, anon, authenticated;
grant select, insert, update, delete on public.google_workspace_connections to service_role;

create table if not exists public.google_drive_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  context_file_id uuid null references public.context_files(id) on delete set null,
  external_file_id text not null,
  file_name text not null,
  mime_type text not null,
  web_view_link text null,
  remote_modified_at timestamptz null,
  sync_status text not null default 'pending'
    check (sync_status in ('synced', 'pending', 'access_revoked', 'not_found', 'error')),
  last_synced_at timestamptz null,
  last_sync_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, workspace_id, external_file_id)
);

create index if not exists idx_google_drive_files_user_workspace
  on public.google_drive_files (user_id, workspace_id, updated_at desc);

create index if not exists idx_google_drive_files_context_file
  on public.google_drive_files (context_file_id);

drop trigger if exists trg_google_drive_files_updated_at on public.google_drive_files;
create trigger trg_google_drive_files_updated_at
  before update on public.google_drive_files
  for each row execute function public.set_updated_at();

alter table public.google_drive_files enable row level security;
revoke all on public.google_drive_files from public, anon, authenticated;
grant select, insert, update, delete on public.google_drive_files to service_role;

alter table public.action_drafts drop constraint if exists action_drafts_action_type_check;
alter table public.action_drafts
  add constraint action_drafts_action_type_check
  check (
    action_type in (
      'record_purchase',
      'record_sale',
      'stock_adjustment',
      'purchase_order_draft',
      'invoice_draft',
      'followup_message',
      'google_sheet_create',
      'google_sheet_append_rows',
      'google_sheet_update_range',
      'google_doc_create',
      'google_doc_edit_text'
    )
  );

alter table public.job_queue drop constraint if exists job_queue_job_type_check;
alter table public.job_queue
  add constraint job_queue_job_type_check
  check (
    job_type in (
      'agent_run',
      'execute_approved_action',
      'send_email',
      'sync_gmail',
      'read_image',
      'scheduled_task_run',
      'sync_google_file'
    )
  );

create unique index if not exists idx_job_queue_active_sync_google_file
  on public.job_queue (ref_id)
  where job_type = 'sync_google_file' and ref_id is not null and status in ('queued', 'running', 'retrying');

-- @down
drop index if exists public.idx_job_queue_active_sync_google_file;

delete from public.job_queue where job_type = 'sync_google_file';
alter table public.job_queue drop constraint if exists job_queue_job_type_check;
alter table public.job_queue
  add constraint job_queue_job_type_check
  check (
    job_type in (
      'agent_run',
      'execute_approved_action',
      'send_email',
      'sync_gmail',
      'read_image',
      'scheduled_task_run'
    )
  );

delete from public.action_drafts
  where action_type in (
    'google_sheet_create',
    'google_sheet_append_rows',
    'google_sheet_update_range',
    'google_doc_create',
    'google_doc_edit_text'
  );
alter table public.action_drafts drop constraint if exists action_drafts_action_type_check;
alter table public.action_drafts
  add constraint action_drafts_action_type_check
  check (
    action_type in (
      'record_purchase',
      'record_sale',
      'stock_adjustment',
      'purchase_order_draft',
      'invoice_draft',
      'followup_message'
    )
  );

revoke all on public.google_drive_files from service_role;
drop table if exists public.google_drive_files;

revoke all on public.google_workspace_connections from service_role;
drop table if exists public.google_workspace_connections;
