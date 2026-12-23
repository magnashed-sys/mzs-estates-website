create table if not exists public.mzs_project_photos (
  project_id uuid not null references public.projects(id) on delete cascade,
  photo_key text not null check (photo_key ~ '^[a-z0-9-]{1,60}$'),
  webp_base64 text not null check (length(webp_base64) between 32 and 600000),
  primary key (project_id, photo_key)
);
alter table public.mzs_project_photos enable row level security;
revoke all on public.mzs_project_photos from anon, authenticated;
grant select on public.mzs_project_photos to authenticated;
do $ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mzs_project_photos' and policyname='Assigned active project and rental offering members read photos') then
create policy "Assigned active project and rental offering members read photos"
on public.mzs_project_photos for select to authenticated
using (
  (select auth.uid()) is not null
  and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.is_active and pr.role in ('client','partner','admin'))
  and exists (select 1 from public.project_access pa join public.projects p on p.id=pa.project_id
              where pa.project_id=mzs_project_photos.project_id and pa.user_id=(select auth.uid()) and p.status='active')
  and exists (select 1 from public.offering_access oa join public.offerings o on o.id=oa.offering_id
              where o.project_id=mzs_project_photos.project_id and oa.user_id=(select auth.uid()) and o.status='active' and o.offering_type='rental')
);
  end if;
end $$;
