-- Local filesystem storage: documents on disk, metadata in DB.
-- For single-tenant demo deployments this is fine. Prod swaps this for S3 or Supabase Storage.
alter table documents add column if not exists local_path text;
