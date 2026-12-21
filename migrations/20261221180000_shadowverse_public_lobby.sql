-- Existing rooms remain private. Only signed-in players can discover public rooms.
alter table shadowverse_private.rooms add column privacy text not null default 'private'
  check (privacy in ('public', 'private'));
create index rooms_public_lobby_idx on shadowverse_private.rooms (created_at desc, id)
  where privacy = 'public' and phase = 'lobby';

create function shadowverse_private.reserve_slot(p_room shadowverse_private.rooms, p_actor text, p_name text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare chosen_slot integer;
begin
  -- Both entry points hold the room row lock before calling this function.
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
  update shadowverse_private.rooms set revision = revision + 1 where id = p_room.id;
  return shadowverse_private.view_room(p_room.id, p_actor);
end $$;
revoke all on function shadowverse_private.reserve_slot(shadowverse_private.rooms,text,text) from public, anon, authenticated;

create or replace function public.shadowverse_join_room(p_code text, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  r shadowverse_private.rooms%rowtype;
begin
  if p_code is null or p_code !~ '^[A-F0-9]{32}$' then
    raise exception 'room_inaccessible' using errcode = '42501';
  end if;
  select * into r from shadowverse_private.rooms
  where invite_hash = pg_catalog.sha256(pg_catalog.convert_to(p_code, 'UTF8')) and invite_expires > pg_catalog.now()
  for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return shadowverse_private.reserve_slot(r, v_actor, p_name);
end $$;

create function public.shadowverse_create_public_room(p_name text, p_mode text, p_capacity integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare created jsonb;
begin
  -- Reuse the same per-account limit and validation as private creation.
  created := public.shadowverse_create_room(p_name, p_mode, p_capacity);
  update shadowverse_private.rooms set privacy = 'public' where id = (created->'room'->>'id')::uuid;
  return created->'room';
end $$;

create function public.shadowverse_list_public_rooms() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform shadowverse_private.actor();
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', open_rooms.id, 'mode', open_rooms.mode, 'capacity', open_rooms.capacity,
    'occupied', open_rooms.occupied) order by open_rooms.created_at desc, open_rooms.id), '[]'::jsonb)
  into result from (
    select r.id, r.mode, r.capacity, r.created_at, seats.occupied
    from shadowverse_private.rooms r
    cross join lateral (select pg_catalog.count(*) as occupied from shadowverse_private.members m where m.room_id = r.id) seats
    where r.privacy = 'public' and r.phase = 'lobby' and seats.occupied < r.capacity
      and r.created_at > pg_catalog.now() - interval '24 hours'
    order by r.created_at desc, r.id limit 50
  ) open_rooms;
  return result;
end $$;

create function public.shadowverse_join_public_room(p_room uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms where id = p_room and privacy = 'public'
    and created_at > pg_catalog.now() - interval '24 hours' for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return shadowverse_private.reserve_slot(r, v_actor, p_name);
end $$;

revoke all on function public.shadowverse_create_public_room(text,text,integer),
  public.shadowverse_list_public_rooms(), public.shadowverse_join_public_room(uuid,text) from public, anon, authenticated;
grant execute on function public.shadowverse_create_public_room(text,text,integer),
  public.shadowverse_list_public_rooms(), public.shadowverse_join_public_room(uuid,text) to authenticated;
