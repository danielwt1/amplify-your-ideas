-- Guests have a room-scoped bearer credential, not an Amplify Auth account.
alter table shadowverse_private.members
  add column account_id text generated always as (
    case when actor_id like 'guest:%' then null else actor_id end
  ) stored;
alter table shadowverse_private.members
  drop constraint members_actor_id_fkey,
  add constraint members_account_id_fkey foreign key (account_id) references auth."user"(id) on delete cascade,
  add constraint members_guest_id_format check (account_id is not null or actor_id ~ '^guest:[a-f0-9]{64}$');
create index members_account_id_idx on shadowverse_private.members (account_id);
-- The primary key covers room-scoped lookups. The new index covers account deletion.
drop index shadowverse_private.members_actor_id_idx;

create function shadowverse_private.guest_actor(p_room uuid, p_secret text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_room is null or p_secret is null or p_secret !~ '^[a-f0-9]{64}$' then
    raise exception 'room_inaccessible' using errcode = '42501';
  end if;
  return 'guest:' || pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_room::text || ':' || p_secret, 'UTF8')), 'hex');
end $$;
revoke all on function shadowverse_private.guest_actor(uuid,text) from public, anon, authenticated;

-- Share the same minimal directory between guests and account holders.
alter function public.shadowverse_list_public_rooms() set schema shadowverse_private;
create or replace function shadowverse_private.shadowverse_list_public_rooms() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', open_rooms.id, 'mode', open_rooms.mode, 'capacity', open_rooms.capacity,
    'occupied', open_rooms.occupied) order by open_rooms.created_at desc, open_rooms.id), '[]'::jsonb)
  from (
    select r.id, r.mode, r.capacity, r.created_at, seats.occupied
    from shadowverse_private.rooms r
    cross join lateral (select pg_catalog.count(*) as occupied from shadowverse_private.members m where m.room_id = r.id) seats
    where r.privacy = 'public' and r.phase = 'lobby' and seats.occupied < r.capacity
      and r.created_at > pg_catalog.now() - interval '24 hours'
    order by r.created_at desc, r.id limit 50
  ) open_rooms;
$$;
revoke all on function shadowverse_private.shadowverse_list_public_rooms() from public, anon, authenticated;

create function public.shadowverse_list_public_rooms() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform shadowverse_private.actor();
  return shadowverse_private.shadowverse_list_public_rooms();
end $$;

create function public.shadowverse_guest_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select shadowverse_private.shadowverse_list_public_rooms();
$$;

create function public.shadowverse_guest_join(p_room uuid, p_code text, p_secret text, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r shadowverse_private.rooms%rowtype;
begin
  if p_room is not null and p_code is null then
    select * into r from shadowverse_private.rooms where id = p_room and privacy = 'public'
      and created_at > pg_catalog.now() - interval '24 hours' for update;
  elsif p_room is null and p_code ~ '^[A-F0-9]{32}$' then
    select * into r from shadowverse_private.rooms
    where invite_hash = pg_catalog.sha256(pg_catalog.convert_to(p_code, 'UTF8')) and invite_expires > pg_catalog.now()
      for update;
  else
    raise exception 'room_inaccessible' using errcode = '42501';
  end if;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return shadowverse_private.reserve_slot(r, shadowverse_private.guest_actor(r.id, p_secret), p_name);
end $$;

create function public.shadowverse_guest_get(p_room uuid, p_secret text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select shadowverse_private.view_room(p_room, shadowverse_private.guest_actor(p_room, p_secret));
$$;

create function public.shadowverse_guest_leave(p_room uuid, p_secret text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.guest_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms rooms where rooms.id = p_room and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  ) for update;
  if not found or r.phase <> 'lobby' then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  delete from shadowverse_private.members where room_id = p_room and actor_id = v_actor;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  update shadowverse_private.rooms set revision = revision + 1 where id = p_room;
end $$;

revoke all on function public.shadowverse_list_public_rooms(), public.shadowverse_guest_list(),
  public.shadowverse_guest_join(uuid,text,text,text), public.shadowverse_guest_get(uuid,text),
  public.shadowverse_guest_leave(uuid,text) from public, anon, authenticated;
grant execute on function public.shadowverse_list_public_rooms() to authenticated;
grant execute on function public.shadowverse_guest_list(), public.shadowverse_guest_join(uuid,text,text,text),
  public.shadowverse_guest_get(uuid,text), public.shadowverse_guest_leave(uuid,text) to anon, authenticated;
