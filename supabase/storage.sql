-- Lead Loder — Supabase Storage bucket for frame images.
-- Run this in Supabase Dashboard -> SQL Editor, AFTER schema.sql.
-- Free tier: 1 GB file storage, 50 MB max per file.
-- Files live under: frames/<user-id>/<project-id>/<shot-id>/<slot>_<time>.<ext>

insert into storage.buckets (id, name, public)
values ('frames', 'frames', true)
on conflict (id) do nothing;

-- Each user may upload only into their own folder.
create policy "users upload own frames"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Anyone with the link can view a frame (the app shows images by URL).
create policy "public read frames"
  on storage.objects for select to public
  using (bucket_id = 'frames');

-- Each user may delete only their own frames.
create policy "users delete own frames"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
