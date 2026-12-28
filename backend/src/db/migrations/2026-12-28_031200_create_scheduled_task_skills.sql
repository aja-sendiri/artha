-- @up
create table if not exists public.scheduled_task_skills (
  task_id uuid not null references public.scheduled_tasks(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, skill_id)
);

create index if not exists idx_scheduled_task_skills_skill_id
  on public.scheduled_task_skills (skill_id);

insert into public.scheduled_task_skills (task_id, skill_id)
select id, skill_id
from public.scheduled_tasks
where skill_id is not null
on conflict (task_id, skill_id) do nothing;

alter table public.scheduled_task_skills enable row level security;
revoke all on public.scheduled_task_skills from public, anon, authenticated;
grant select, insert, update, delete on public.scheduled_task_skills to service_role;

-- @down
revoke select, insert, update, delete on public.scheduled_task_skills from service_role;
drop index if exists public.idx_scheduled_task_skills_skill_id;
drop table if exists public.scheduled_task_skills;
