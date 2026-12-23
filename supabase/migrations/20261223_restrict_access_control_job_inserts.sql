-- Door jobs are created only by the app's server (service role) and by pg_cron (postgres).
-- Neither needs an insert policy, so no browser-held key should be able to create one.
drop policy if exists "Anyone can create jobs" on public.access_control_jobs;
drop policy if exists "authenticated users can insert access control jobs" on public.access_control_jobs;

revoke insert on public.access_control_jobs from anon, authenticated;
