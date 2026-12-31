-- @up
create table if not exists public.google_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  refresh_token_encrypted text not null,
  granted_scopes text[] not null default '{}'::text[],
  target_workspace_id uuid null references public.workspaces(id) on delete set null,
  default_calendar_id text not null default 'primary',
  needs_reconnect boolean not null default false,
  last_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_google_calendar_connections_updated_at on public.google_calendar_connections;
create trigger trg_google_calendar_connections_updated_at
  before update on public.google_calendar_connections
  for each row execute function public.set_updated_at();

alter table public.google_calendar_connections enable row level security;
revoke all on public.google_calendar_connections from public, anon, authenticated;
grant select, insert, update, delete on public.google_calendar_connections to service_role;

create table if not exists public.telegram_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null unique,
  chat_type text not null default 'private'
    check (chat_type in ('private', 'group', 'supergroup', 'channel')),
  telegram_username text null,
  display_name text null,
  target_workspace_id uuid null references public.workspaces(id) on delete set null,
  notify_approvals boolean not null default true,
  needs_reconnect boolean not null default false,
  last_error text null,
  connected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_telegram_connections_updated_at on public.telegram_connections;
create trigger trg_telegram_connections_updated_at
  before update on public.telegram_connections
  for each row execute function public.set_updated_at();

alter table public.telegram_connections enable row level security;
revoke all on public.telegram_connections from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_connections to service_role;

create table if not exists public.telegram_link_nonces (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid null references public.workspaces(id) on delete set null,
  expires_at timestamptz not null,
  consumed_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_telegram_link_nonces_user_expires
  on public.telegram_link_nonces (user_id, expires_at desc);

alter table public.telegram_link_nonces enable row level security;
revoke all on public.telegram_link_nonces from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_link_nonces to service_role;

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
      'google_doc_edit_text',
      'google_calendar_event_create',
      'google_calendar_event_update'
    )
  );

-- @down
delete from public.action_drafts
  where action_type in (
    'google_calendar_event_create',
    'google_calendar_event_update'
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
      'followup_message',
      'google_sheet_create',
      'google_sheet_append_rows',
      'google_sheet_update_range',
      'google_doc_create',
      'google_doc_edit_text'
    )
  );

revoke all on public.telegram_link_nonces from service_role;
drop table if exists public.telegram_link_nonces;

revoke all on public.telegram_connections from service_role;
drop table if exists public.telegram_connections;

revoke all on public.google_calendar_connections from service_role;
drop table if exists public.google_calendar_connections;
