-- 046: the "Who can view?" setting was removed. Every league and championship page is public, so make any page that was Admin only public.
-- Safe to run more than once.
update public.championships set page_published = true where page_published is distinct from true;
update public.leagues set page_published = true where page_published is distinct from true;
