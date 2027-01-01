-- @up
alter table public.bug_reports
  add column if not exists screenshot_path text,
  add column if not exists screenshot_file_name text
    check (screenshot_file_name is null or length(screenshot_file_name) <= 120),
  add column if not exists screenshot_mime_type text
    check (screenshot_mime_type is null or screenshot_mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column if not exists screenshot_file_size integer
    check (screenshot_file_size is null or screenshot_file_size between 1 and 5242880);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-report-screenshots',
  'bug-report-screenshots',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- @down
delete from storage.objects where bucket_id = 'bug-report-screenshots';
delete from storage.buckets where id = 'bug-report-screenshots';
alter table public.bug_reports
  drop column if exists screenshot_file_size,
  drop column if exists screenshot_mime_type,
  drop column if exists screenshot_file_name,
  drop column if exists screenshot_path;
