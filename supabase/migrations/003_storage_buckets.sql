-- Gacha Charm — Migration 003: Supabase Storage Bucket & Policies
-- Public read for product media; Manager/Owner write/delete only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-media',
  'product-media',
  true,
  5242880, -- 5MB limit per file
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/webm']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/webm'];

drop policy if exists "product_media_public_read" on storage.objects;
create policy "product_media_public_read" on storage.objects
  for select using (bucket_id = 'product-media');

drop policy if exists "product_media_manager_insert" on storage.objects;
create policy "product_media_manager_insert" on storage.objects
  for insert with check (bucket_id = 'product-media' and public.is_manager_or_above());

drop policy if exists "product_media_manager_update" on storage.objects;
create policy "product_media_manager_update" on storage.objects
  for update using (bucket_id = 'product-media' and public.is_manager_or_above());

drop policy if exists "product_media_manager_delete" on storage.objects;
create policy "product_media_manager_delete" on storage.objects
  for delete using (bucket_id = 'product-media' and public.is_manager_or_above());
