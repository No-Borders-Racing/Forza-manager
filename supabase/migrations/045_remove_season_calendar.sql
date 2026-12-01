-- 045: the separate public season calendar page was removed. Public pages now live at the championship level only.
-- Safe to run more than once.
drop function if exists public.public_calendar(uuid);
alter table public.seasons drop column if exists calendar_published;
