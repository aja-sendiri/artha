-- @up
alter table public.conversations
  add column if not exists pinned_at timestamptz null;

create index if not exists idx_conversations_user_ws_pinned_updated
  on public.conversations (user_id, workspace_id, pinned_at desc nulls last, updated_at desc);

create or replace function public.set_conversations_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'pinned_at' - 'updated_at') is not distinct from (to_jsonb(old) - 'pinned_at' - 'updated_at')
     and new.updated_at is not distinct from old.updated_at then
    return new;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_conversations_updated_at() from public, anon, authenticated;

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_conversations_updated_at();

-- @down
drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

drop function if exists public.set_conversations_updated_at();

drop index if exists public.idx_conversations_user_ws_pinned_updated;

alter table public.conversations
  drop column if exists pinned_at;
