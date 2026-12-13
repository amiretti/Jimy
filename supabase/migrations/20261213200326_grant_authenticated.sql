-- Table privileges for the Data API.
-- New Supabase projects do not grant DML on public tables to API roles by default.
-- Access is still scoped by the RLS policies in 20261126173620_init.sql; anon gets nothing.
grant select, insert, update, delete on all tables in schema public to authenticated;
