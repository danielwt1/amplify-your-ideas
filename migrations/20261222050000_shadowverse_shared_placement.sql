-- Shared composition parameters, independent of immutable sealed originals.
create table shadowverse_private.sculpt_placements (
  room_id uuid not null references shadowverse_private.rooms(id) on delete cascade,
  round integer not null check (round between 1 and 10),
  version integer not null check (version > 0),
  positions jsonb,
  primary key(room_id,round),
  check (positions is null or jsonb_typeof(positions)='array')
);
alter table shadowverse_private.sculpt_placements enable row level security;
revoke all on shadowverse_private.sculpt_placements from public,anon,authenticated;

create function public.shadowverse_placement_get(p_room uuid,p_secret text,p_round integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype;
  d shadowverse_private.sculpt_placements%rowtype;
begin
  select * into r from shadowverse_private.rooms where id=p_room and sculpt_online and mode='sculpture'
    and exists(select 1 from shadowverse_private.members where room_id=p_room and actor_id=v_actor);
  if not found then raise exception 'room_inaccessible' using errcode='42501'; end if;
  if p_round is null or p_round < 1 or p_round > r.round then raise exception 'round_mismatch' using errcode='55000'; end if;
  if p_round=r.round and r.phase<>'revealed' then raise exception 'sculpture_hidden' using errcode='55000'; end if;
  if (select count(*) from shadowverse_private.sculpt_submissions where room_id=p_room and round=p_round)<>r.capacity
    then raise exception 'round_unavailable' using errcode='55000'; end if;
  select * into d from shadowverse_private.sculpt_placements where room_id=p_room and round=p_round;
  return pg_catalog.jsonb_build_object('version',coalesce(d.version,0),'positions',d.positions);
end $$;

create function public.shadowverse_placement_put(p_room uuid,p_secret text,p_round integer,p_expected integer,p_positions jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype;
  d shadowverse_private.sculpt_placements%rowtype;
  item jsonb;
  axis jsonb;
  i integer:=0;
  slots text[];
begin
  select * into r from shadowverse_private.rooms where id=p_room and sculpt_online and mode='sculpture'
    and host_id=v_actor and exists(select 1 from shadowverse_private.members where room_id=p_room and actor_id=v_actor)
    for update;
  if not found then raise exception 'host_required' using errcode='42501'; end if;
  if p_round is null or p_round<>r.round or r.phase<>'revealed' then raise exception 'round_mismatch' using errcode='55000'; end if;
  select pg_catalog.array_agg(pg_catalog.chr(64+m.slot) order by m.slot) into slots
    from shadowverse_private.sculpt_submissions s join shadowverse_private.members m using(room_id,actor_id)
    where s.room_id=p_room and s.round=p_round;
  if coalesce(pg_catalog.cardinality(slots),0)<>r.capacity then raise exception 'round_unavailable' using errcode='55000'; end if;
  if p_expected is null or p_expected<0 or (p_positions is not null and pg_catalog.octet_length(p_positions::text)>2048)
    then raise exception 'invalid_placement' using errcode='22023'; end if;
  if p_positions is not null then
    if pg_catalog.jsonb_typeof(p_positions)<>'array' then raise exception 'invalid_placement' using errcode='22023'; end if;
    if pg_catalog.jsonb_array_length(p_positions)<>r.capacity then raise exception 'invalid_placement' using errcode='22023'; end if;
    for item in select value from pg_catalog.jsonb_array_elements(p_positions) loop
      i:=i+1;
      if pg_catalog.jsonb_typeof(item)<>'object' or item->>'slot' is distinct from slots[i]
        or pg_catalog.jsonb_typeof(item->'offset') is distinct from 'array'
        then raise exception 'invalid_placement' using errcode='22023'; end if;
      if item - 'slot' - 'offset' <> '{}'::jsonb or pg_catalog.jsonb_array_length(item->'offset')<>3
        then raise exception 'invalid_placement' using errcode='22023'; end if;
      for axis in select value from pg_catalog.jsonb_array_elements(item->'offset') loop
        if pg_catalog.jsonb_typeof(axis)<>'number' then raise exception 'invalid_placement' using errcode='22023'; end if;
        if (axis::text)::numeric < -40 or (axis::text)::numeric > 40 then raise exception 'invalid_placement' using errcode='22023'; end if;
      end loop;
    end loop;
  end if;
  select * into d from shadowverse_private.sculpt_placements where room_id=p_room and round=p_round;
  if d.positions is not distinct from p_positions then
    return pg_catalog.jsonb_build_object('version',coalesce(d.version,0),'positions',d.positions);
  end if;
  if coalesce(d.version,0)<>p_expected then raise exception 'placement_conflict' using errcode='55000'; end if;
  insert into shadowverse_private.sculpt_placements(room_id,round,version,positions)
    values(p_room,p_round,p_expected+1,p_positions)
    on conflict(room_id,round) do update set version=excluded.version,positions=excluded.positions;
  update shadowverse_private.rooms set revision=revision+1 where id=p_room;
  return pg_catalog.jsonb_build_object('version',p_expected+1,'positions',p_positions);
end $$;
revoke all on function public.shadowverse_placement_get(uuid,text,integer),
 public.shadowverse_placement_put(uuid,text,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.shadowverse_placement_get(uuid,text,integer),
 public.shadowverse_placement_put(uuid,text,integer,integer,jsonb) to anon,authenticated;
