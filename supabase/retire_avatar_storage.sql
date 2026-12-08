-- Run only for projects that applied the old avatar storage migration.
-- In Supabase Storage, make the avatars bucket private, then empty and delete it.
-- Use the Dashboard or Storage API so the underlying files are deleted.
begin;
drop policy if exists "Public avatar reads" on storage.objects;
drop policy if exists "Upload own avatars" on storage.objects;
drop policy if exists "Delete own avatars" on storage.objects;
commit;
