-- @up
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'brand-assets',
  'brand-assets',
  true,
  524288,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "brand_assets_public_read" on storage.objects;
create policy "brand_assets_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'brand-assets');

-- @down
drop policy if exists "brand_assets_public_read" on storage.objects;
delete from storage.objects where bucket_id = 'brand-assets';
delete from storage.buckets where id = 'brand-assets';
