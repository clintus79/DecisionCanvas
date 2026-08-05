-- Client logo: a nullable URL column plus a public storage bucket for the
-- uploaded image. Owner-scoped by path prefix (first path segment = owner_id)
-- so RLS on storage.objects mirrors the owner-scoped pattern used everywhere
-- else; read is public since a logo isn't sensitive and this avoids needing
-- signed URLs just to render an <img>.

alter table public.clients add column logo_url text;

insert into storage.buckets (id, name, public)
values ('client-logos', 'client-logos', true)
on conflict (id) do nothing;

create policy "client logos: owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'client-logos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "client logos: owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'client-logos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "client logos: owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'client-logos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "client logos: public read" on storage.objects
  for select to public
  using (bucket_id = 'client-logos');
