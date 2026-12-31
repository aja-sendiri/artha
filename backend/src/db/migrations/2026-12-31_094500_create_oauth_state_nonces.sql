-- @up
create table if not exists public.oauth_state_nonces (
  nonce_hash text primary key,
  purpose text not null
    check (purpose in ('gmail', 'google_workspace', 'google_calendar')),
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz not null default now()
);

create index if not exists idx_oauth_state_nonces_expires_at
  on public.oauth_state_nonces (expires_at);

alter table public.oauth_state_nonces enable row level security;
revoke all on public.oauth_state_nonces from public, anon, authenticated;
grant select, insert, update, delete on public.oauth_state_nonces to service_role;

-- @down
revoke all on public.oauth_state_nonces from service_role;
drop table if exists public.oauth_state_nonces;
