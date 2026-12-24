-- Opt-in room companions. One ephemeral position per room member, never a
-- public feed; expired rows are ignored and a member's heartbeat replaces it.
create table shadowverse_private.museum_presence(
  room_id uuid not null,
  actor_id text not null,
  scope text not null check(pg_catalog.char_length(scope)<=500),
  x double precision not null check(x between -3.75 and 3.75),
  z double precision not null check(z between -36 and 1.6),
  yaw double precision not null check(yaw between -3.142 and 3.142),
  seen_at timestamptz not null,
  primary key(room_id,actor_id),
  foreign key(room_id,actor_id) references shadowverse_private.members(room_id,actor_id) on delete cascade
);
alter table shadowverse_private.museum_presence enable row level security;
revoke all on shadowverse_private.museum_presence from public,anon,authenticated;
create function public.shadowverse_museum_visit(p_room uuid,p_secret text,p_scope text,p_x double precision,p_z double precision,p_yaw double precision)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); result jsonb;
begin
  if not exists(select 1 from shadowverse_private.members where room_id=p_room and actor_id=actor) then
    raise exception 'museum_visit_inaccessible' using errcode='42501';
  end if;
  if p_scope is not null and p_x is null and p_z is null and p_yaw is null then
    delete from shadowverse_private.museum_presence where room_id=p_room and actor_id=actor and scope=p_scope;
    return '[]'::jsonb;
  end if;
  if p_scope is null or pg_catalog.char_length(p_scope)>500 or p_scope !~ '^(recent|current|previous):([0-9a-f-]{36},?){1,12}$'
     or p_x is null or p_z is null or p_yaw is null
     or not (p_x between -3.75 and 3.75 and p_z between -36 and 1.6 and p_yaw between -3.142 and 3.142) then
    raise exception 'invalid_museum_visit' using errcode='22023';
  end if;
  insert into shadowverse_private.museum_presence(room_id,actor_id,scope,x,z,yaw,seen_at)
    values(p_room,actor,p_scope,p_x,p_z,p_yaw,pg_catalog.clock_timestamp())
    on conflict(room_id,actor_id) do update set scope=excluded.scope,x=excluded.x,z=excluded.z,yaw=excluded.yaw,seen_at=excluded.seen_at;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot',pg_catalog.chr(64+m.slot),'x',v.x,'z',v.z,'yaw',v.yaw) order by m.slot),'[]'::jsonb)
    into result from shadowverse_private.museum_presence v join shadowverse_private.members m using(room_id,actor_id)
    where v.room_id=p_room and v.actor_id<>actor and v.scope=p_scope and v.seen_at>pg_catalog.clock_timestamp()-interval '8 seconds';
  return result;
end $$;
revoke all on function public.shadowverse_museum_visit(uuid,text,text,double precision,double precision,double precision) from public,anon,authenticated;
grant execute on function public.shadowverse_museum_visit(uuid,text,text,double precision,double precision,double precision) to anon,authenticated;
