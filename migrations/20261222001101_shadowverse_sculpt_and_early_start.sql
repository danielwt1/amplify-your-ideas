-- Online sculpture uses the same locked transition as blind painting.
alter table shadowverse_private.rooms add column sculpt_online boolean not null default false;

create or replace function shadowverse_private.view_room(p_room uuid, p_actor text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare result jsonb;
begin
  select pg_catalog.jsonb_build_object(
    'id', r.id, 'mode', r.mode, 'capacity', r.capacity, 'phase', r.phase,
    'revision', r.revision, 'round', r.round,
    'me', pg_catalog.chr(64 + me.slot), 'isHost', r.host_id = p_actor,
    'players', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'slot', pg_catalog.chr(64 + m.slot), 'name', m.name,
      'ready', submitted.actor_id is not null, 'hasDraft', submitted.actor_id is not null)
      order by m.slot) from shadowverse_private.members m
      left join shadowverse_private.paint_submissions submitted using (room_id, actor_id)
      where m.room_id = r.id), 'previousRounds', '[]'::jsonb)
    || case when r.paint_online then '{"paintOnline":true}'::jsonb else '{}'::jsonb end
    || case when r.sculpt_online then '{"sculptOnline":true}'::jsonb else '{}'::jsonb end
  into result
  from shadowverse_private.rooms r join shadowverse_private.members me on me.room_id = r.id and me.actor_id = p_actor
  where r.id = p_room;
  if result is null then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return result;
end $$;

create or replace function shadowverse_private.reserve_slot(p_room shadowverse_private.rooms, p_actor text, p_name text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  chosen_slot integer;
  start_workshop boolean;
begin
  if exists(select 1 from shadowverse_private.members m where m.room_id = p_room.id and m.actor_id = p_actor) then
    return shadowverse_private.view_room(p_room.id, p_actor);
  end if;
  if p_room.phase <> 'lobby' then raise exception 'room_started' using errcode = '55000'; end if;
  select s into chosen_slot from pg_catalog.generate_series(1, p_room.capacity) as s
  where not exists(select 1 from shadowverse_private.members m where m.room_id = p_room.id and m.slot = s)
  order by s limit 1;
  if chosen_slot is null then raise exception 'room_full' using errcode = '55000'; end if;
  insert into shadowverse_private.members(room_id, actor_id, slot, name)
  values(p_room.id, p_actor, chosen_slot, shadowverse_private.checked_name(p_name));
  start_workshop := (p_room.paint_online or p_room.sculpt_online) and p_room.capacity = (
    select pg_catalog.count(*) from shadowverse_private.members where room_id = p_room.id);
  update shadowverse_private.rooms set revision = revision + 1,
    phase = case when start_workshop then 'creating' else phase end,
    round = case when start_workshop then 1 else round end where id = p_room.id;
  return shadowverse_private.view_room(p_room.id, p_actor);
end $$;

create function public.shadowverse_sculpt_enable(p_room uuid, p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  full_room boolean;
begin
  select * into r from shadowverse_private.rooms where id = p_room and host_id = v_actor and mode = 'sculpture' for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if not r.sculpt_online then
    if r.phase <> 'lobby' then raise exception 'room_started' using errcode = '55000'; end if;
    full_room := r.capacity = (select pg_catalog.count(*) from shadowverse_private.members where room_id = r.id);
    update shadowverse_private.rooms set sculpt_online = true, revision = revision + 1,
      phase = case when full_room then 'creating' else phase end,
      round = case when full_room then 1 else round end where id = r.id;
  end if;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_start_online(p_room uuid, p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  occupied integer;
begin
  select * into r from shadowverse_private.rooms
  where id = p_room and host_id = v_actor and (paint_online or sculpt_online) for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if r.phase = 'lobby' then
    select pg_catalog.count(*) into occupied from shadowverse_private.members where room_id = p_room;
    if occupied < 2 then raise exception 'room_not_ready' using errcode = '55000'; end if;
    -- Close admissions and seal the actual size used by the existing reveal check.
    update shadowverse_private.rooms set phase = 'creating', round = 1, capacity = occupied,
      revision = revision + 1 where id = p_room;
  end if;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

revoke all on function public.shadowverse_sculpt_enable(uuid,text), public.shadowverse_start_online(uuid,text)
  from public, anon, authenticated;
grant execute on function public.shadowverse_sculpt_enable(uuid,text), public.shadowverse_start_online(uuid,text)
  to anon, authenticated;
