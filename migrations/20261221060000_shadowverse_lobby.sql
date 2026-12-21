-- Private, transactional lobby. Only explicit authenticated RPCs are exposed.
create schema shadowverse_private;
revoke all on schema shadowverse_private from public, anon, authenticated;

create table shadowverse_private.rooms (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  host_id text not null references auth."user"(id) on delete cascade,
  mode text not null check (mode in ('painting','sculpture')),
  capacity integer not null check (capacity between 2 and 4),
  phase text not null default 'lobby' check (phase in ('lobby','creating')),
  revision integer not null default 0 check (revision >= 0),
  round integer not null default 0,
  invite_hash bytea not null unique,
  invite_expires timestamptz not null,
  created_at timestamptz not null default pg_catalog.now()
);

create index rooms_host_created on shadowverse_private.rooms(host_id, created_at);

create table shadowverse_private.members (
  room_id uuid not null references shadowverse_private.rooms(id) on delete cascade,
  actor_id text not null references auth."user"(id) on delete cascade,
  slot integer not null check (slot between 1 and 4),
  name text not null check (pg_catalog.char_length(name) between 1 and 40),
  primary key (room_id, actor_id),
  unique (room_id, slot)
);

alter table shadowverse_private.rooms enable row level security;
alter table shadowverse_private.members enable row level security;
revoke all on all tables in schema shadowverse_private from public, anon, authenticated;

-- Only callable inside the trusted RPCs. Authentication is always derived
-- from auth.uid(), never from a caller-supplied id or a visible slot.
create function shadowverse_private.actor() returns text
language plpgsql stable set search_path = '' as $$
declare actor_id text := auth.uid();
begin
  if actor_id is null or actor_id = '' then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  return actor_id;
end $$;

create function shadowverse_private.checked_name(input_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare result text := pg_catalog.btrim(input_name);
begin
  if result is null or pg_catalog.char_length(result) not between 1 and 40 or result ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  return result;
end $$;

create function shadowverse_private.view_room(p_room uuid, p_actor text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare result jsonb;
begin
  select pg_catalog.jsonb_build_object(
    'id', r.id, 'mode', r.mode, 'capacity', r.capacity, 'phase', r.phase,
    'revision', r.revision, 'round', r.round,
    'me', pg_catalog.chr(64 + me.slot), 'isHost', r.host_id = p_actor,
    'players', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'slot', pg_catalog.chr(64 + m.slot), 'name', m.name, 'ready', false, 'hasDraft', false)
      order by m.slot) from shadowverse_private.members m where m.room_id = r.id),
    'previousRounds', '[]'::jsonb)
  into result
  from shadowverse_private.rooms r join shadowverse_private.members me
    on me.room_id = r.id and me.actor_id = p_actor
  where r.id = p_room;
  if result is null then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return result;
end $$;

create function public.shadowverse_create_room(p_name text, p_mode text, p_capacity integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor_id text := shadowverse_private.actor();
  checked_name text := shadowverse_private.checked_name(p_name);
  token text := pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''));
  room_id uuid;
begin
  if p_mode is null or p_mode not in ('painting','sculpture') or p_capacity is null or p_capacity not between 2 and 4 then
    raise exception 'invalid_room' using errcode = '22023';
  end if;
  -- Serialize room creation by identity; bound accidental bursts and abuse.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor_id, 1819));
  if (select pg_catalog.count(*) from shadowverse_private.rooms where host_id = actor_id
      and created_at > pg_catalog.now() - interval '24 hours') >= 10 then
    raise exception 'room_creation_limit' using errcode = '55000';
  end if;
  insert into shadowverse_private.rooms(host_id, mode, capacity, invite_hash, invite_expires)
  values(actor_id, p_mode, p_capacity, pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')), pg_catalog.now() + interval '24 hours')
  returning id into room_id;
  insert into shadowverse_private.members(room_id, actor_id, slot, name)
  values(room_id, actor_id, 1, checked_name);
  return pg_catalog.jsonb_build_object('room', shadowverse_private.view_room(room_id, actor_id), 'inviteCode', token);
end $$;

create function public.shadowverse_join_room(p_code text, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  r shadowverse_private.rooms%rowtype;
  chosen_slot integer;
begin
  if p_code is null or p_code !~ '^[A-F0-9]{32}$' then
    raise exception 'room_inaccessible' using errcode = '42501';
  end if;
  -- Serialize every change to membership/phase on this row. No read-then-write
  -- race can allocate the same slot or exceed capacity.
  select * into r from shadowverse_private.rooms
  where invite_hash = pg_catalog.sha256(pg_catalog.convert_to(p_code, 'UTF8')) and invite_expires > pg_catalog.now()
  for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if exists(select 1 from shadowverse_private.members m where m.room_id = r.id and m.actor_id = v_actor) then
    return shadowverse_private.view_room(r.id, v_actor);
  end if;
  if r.phase <> 'lobby' then raise exception 'room_started' using errcode = '55000'; end if;
  select s into chosen_slot from pg_catalog.generate_series(1, r.capacity) as s
  where not exists(select 1 from shadowverse_private.members m where m.room_id = r.id and m.slot = s)
  order by s limit 1;
  if chosen_slot is null then raise exception 'room_full' using errcode = '55000'; end if;
  insert into shadowverse_private.members(room_id, actor_id, slot, name)
  values(r.id, v_actor, chosen_slot, shadowverse_private.checked_name(p_name));
  update shadowverse_private.rooms set revision = revision + 1 where id = r.id;
  return shadowverse_private.view_room(r.id, v_actor);
end $$;

create function public.shadowverse_get_room(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return shadowverse_private.view_room(p_room, shadowverse_private.actor());
end $$;

create function public.shadowverse_rotate_invite(p_room uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  token text := pg_catalog.upper(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''));
begin
  update shadowverse_private.rooms set invite_hash = pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')),
    invite_expires = pg_catalog.now() + interval '24 hours'
  where id = p_room and host_id = v_actor and phase = 'lobby';
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return token;
end $$;

create function public.shadowverse_leave_lobby(p_room uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms where id = p_room for update;
  if not found or r.host_id = v_actor or r.phase <> 'lobby' then
    raise exception 'cannot_leave_lobby' using errcode = '42501';
  end if;
  delete from shadowverse_private.members where room_id = r.id and actor_id = v_actor;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  update shadowverse_private.rooms set revision = revision + 1 where id = r.id;
end $$;

create function public.shadowverse_start_round(p_room uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.actor();
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms where id = p_room for update;
  if not found or r.host_id <> v_actor then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if r.phase <> 'lobby' then raise exception 'room_started' using errcode = '55000'; end if;
  if (select pg_catalog.count(*) from shadowverse_private.members where room_id = r.id) <> r.capacity then
    raise exception 'room_not_ready' using errcode = '55000';
  end if;
  update shadowverse_private.rooms set phase = 'creating', round = 1, revision = revision + 1 where id = r.id;
  return shadowverse_private.view_room(r.id, v_actor);
end $$;

-- Explicitly revoke default PUBLIC execution; no blanket grants to functions.
revoke all on all functions in schema shadowverse_private from public, anon, authenticated;
revoke all on function public.shadowverse_create_room(text,text,integer), public.shadowverse_join_room(text,text),
  public.shadowverse_get_room(uuid), public.shadowverse_rotate_invite(uuid),
  public.shadowverse_leave_lobby(uuid), public.shadowverse_start_round(uuid) from public, anon, authenticated;
grant execute on function public.shadowverse_create_room(text,text,integer), public.shadowverse_join_room(text,text),
  public.shadowverse_get_room(uuid), public.shadowverse_rotate_invite(uuid),
  public.shadowverse_leave_lobby(uuid), public.shadowverse_start_round(uuid) to authenticated;
