-- A host may be a registered account or the holder of a room-scoped credential.
alter table shadowverse_private.rooms
  add column host_account_id text generated always as (
    case when host_id like 'guest:%' then null else host_id end
  ) stored,
  add column guest_creator_hash bytea;
alter table shadowverse_private.rooms
  drop constraint rooms_host_id_fkey,
  add constraint rooms_host_account_id_fkey foreign key (host_account_id) references auth."user"(id) on delete cascade,
  add constraint rooms_host_identity check (
    (host_account_id is not null and guest_creator_hash is null)
    or (host_account_id is null and host_id ~ '^guest:[a-f0-9]{64}$'
      and guest_creator_hash is not null and octet_length(guest_creator_hash) = 32)
  );
create index rooms_host_account_id_idx on shadowverse_private.rooms (host_account_id);
create index rooms_guest_created_idx on shadowverse_private.rooms (created_at)
  where guest_creator_hash is not null;

create function public.shadowverse_guest_rotate(p_room uuid, p_secret text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor_id text := shadowverse_private.guest_actor(p_room, p_secret);
  token text := pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''));
begin
  update shadowverse_private.rooms set invite_hash = pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')),
    invite_expires = pg_catalog.now() + interval '24 hours'
  where id = p_room and host_id = actor_id and privacy = 'private' and phase = 'lobby';
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return token;
end $$;

create function public.shadowverse_guest_create(p_room uuid, p_secret text, p_name text,
  p_mode text, p_capacity integer, p_privacy text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.guest_actor(p_room, p_secret);
  creator_hash bytea := pg_catalog.sha256(pg_catalog.convert_to('guest-host:' || p_secret, 'UTF8'));
  checked_name text := shadowverse_private.checked_name(p_name);
  token text := pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''));
  r shadowverse_private.rooms%rowtype;
  browser_total bigint;
  guest_total bigint;
begin
  if p_mode is null or p_mode not in ('painting', 'sculpture') or p_capacity is null
    or p_capacity not between 2 and 4 or p_privacy is null or p_privacy not in ('public', 'private') then
    raise exception 'invalid_room' using errcode = '22023';
  end if;
  -- Serialize guest creation and its quota across new and reused browser credentials.
  perform pg_catalog.pg_advisory_xact_lock(742821, 1);
  select * into r from shadowverse_private.rooms where id = p_room;
  if found then
    if r.host_id <> v_actor or r.mode <> p_mode or r.capacity <> p_capacity or r.privacy <> p_privacy then
      raise exception 'room_inaccessible' using errcode = '42501';
    end if;
    token := null;
    if r.phase = 'lobby' and r.privacy = 'private' then
      token := public.shadowverse_guest_rotate(p_room, p_secret);
    end if;
  else
    select pg_catalog.count(*) filter (where guest_creator_hash = creator_hash), pg_catalog.count(*)
    into browser_total, guest_total from shadowverse_private.rooms
    where guest_creator_hash is not null and created_at > pg_catalog.now() - interval '24 hours';
    if browser_total >= 10 or guest_total >= 100 then
      raise exception 'room_creation_limit' using errcode = '55000';
    end if;
    insert into shadowverse_private.rooms(id, host_id, guest_creator_hash, mode, capacity, privacy, invite_hash, invite_expires)
    values(p_room, v_actor, creator_hash, p_mode, p_capacity, p_privacy,
      pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')), pg_catalog.now() + interval '24 hours');
    insert into shadowverse_private.members(room_id, actor_id, slot, name)
    values(p_room, v_actor, 1, checked_name);
  end if;
  return pg_catalog.jsonb_build_object('room', shadowverse_private.view_room(p_room, v_actor),
    'inviteCode', case when p_privacy = 'private' then token end);
end $$;

-- Guest hosts remain in slot A, just like hosts with an account.
create or replace function public.shadowverse_guest_leave(p_room uuid, p_secret text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.guest_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms rooms where rooms.id = p_room and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  ) for update;
  if not found or r.host_id = v_actor or r.phase <> 'lobby' then
    raise exception 'room_inaccessible' using errcode = '42501';
  end if;
  delete from shadowverse_private.members where room_id = p_room and actor_id = v_actor;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  update shadowverse_private.rooms set revision = revision + 1 where id = p_room;
end $$;

revoke all on function public.shadowverse_guest_create(uuid,text,text,text,integer,text),
  public.shadowverse_guest_rotate(uuid,text) from public, anon, authenticated;
grant execute on function public.shadowverse_guest_create(uuid,text,text,text,integer,text),
  public.shadowverse_guest_rotate(uuid,text) to anon, authenticated;
