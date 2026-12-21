create function public.mzs_trader_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',d.owner_id,'rev',d.revision,'desk',d.payload,'archive',a.payload)
 from public.mzs_trader_files d
 join public.mzs_trader_files a on a.owner_id=d.owner_id and a.revision=d.revision and a.name='archive.json'
 join public.profiles p on p.id=d.owner_id and p.is_active is true and p.role='admin'
 where d.name='desk.json'
$$;
revoke all on function public.mzs_trader_snapshot() from public, anon, authenticated;
grant execute on function public.mzs_trader_snapshot() to service_role;
create function public.mzs_trader_advance(person uuid,prior bigint,desk_body text,archive_body text) returns bigint
language plpgsql security definer set search_path='' as $$
declare affected int;
begin
 if prior is null or prior<1 or desk_body is null or archive_body is null
 or length(desk_body)>11000000 or length(archive_body)>11000000
 or left(desk_body,4)<>'H4sI' or left(archive_body,4)<>'H4sI'
 or not exists(select 1 from public.profiles where id=person and is_active is true and role='admin')
 then raise exception 'invalid trader update'; end if;
 update public.mzs_trader_files set revision=prior+1,updated_at=now(),
 payload=case name when 'desk.json' then desk_body else archive_body end
 where owner_id=person and revision=prior and name in ('desk.json','archive.json');
 get diagnostics affected=row_count;
 if affected<>2 then raise exception 'trader revision changed'; end if;
 return prior+1;
end $$;
revoke all on function public.mzs_trader_advance(uuid,bigint,text,text) from public, anon, authenticated;
grant execute on function public.mzs_trader_advance(uuid,bigint,text,text) to service_role;
