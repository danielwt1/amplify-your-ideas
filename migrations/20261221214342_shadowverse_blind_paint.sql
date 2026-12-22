-- Existing lobbies keep their lifecycle. The online painting client enables blind play when hosting.
alter table shadowverse_private.rooms add column paint_online boolean not null default false;
alter table shadowverse_private.rooms drop constraint rooms_phase_check,
  add constraint rooms_phase_check check (phase in ('lobby', 'creating', 'revealed'));

create table shadowverse_private.paint_submissions (
  room_id uuid not null,
  actor_id text not null,
  png text not null check (length(png) between 64 and 1420000),
  primary key (room_id, actor_id),
  foreign key (room_id, actor_id) references shadowverse_private.members(room_id, actor_id) on delete cascade
);
alter table shadowverse_private.paint_submissions enable row level security;
revoke all on shadowverse_private.paint_submissions from public, anon, authenticated;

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
  start_painting boolean;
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
  start_painting := p_room.paint_online and p_room.capacity = (
    select pg_catalog.count(*) from shadowverse_private.members where room_id = p_room.id);
  update shadowverse_private.rooms set revision = revision + 1,
    phase = case when start_painting then 'creating' else phase end,
    round = case when start_painting then 1 else round end where id = p_room.id;
  return shadowverse_private.view_room(p_room.id, p_actor);
end $$;

create function shadowverse_private.paint_actor(p_room uuid, p_secret text) returns text
language sql stable set search_path = '' as $$
  select case when p_secret is null then shadowverse_private.actor()
    else shadowverse_private.guest_actor(p_room, p_secret) end;
$$;
revoke all on function shadowverse_private.paint_actor(uuid,text) from public, anon, authenticated;

create function public.shadowverse_paint_enable(p_room uuid, p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  full_room boolean;
begin
  select * into r from shadowverse_private.rooms where id = p_room and host_id = v_actor and mode = 'painting' for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if not r.paint_online then
    if r.phase <> 'lobby' then raise exception 'room_started' using errcode = '55000'; end if;
    full_room := r.capacity = (select pg_catalog.count(*) from shadowverse_private.members where room_id = r.id);
    update shadowverse_private.rooms set paint_online = true, revision = revision + 1,
      phase = case when full_room then 'creating' else phase end,
      round = case when full_room then 1 else round end where id = r.id;
  end if;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_paint_submit(p_room uuid, p_secret text, p_png text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  previous text;
  image_bytes bytea;
  all_ready boolean;
begin
  select * into r from shadowverse_private.rooms where id = p_room and paint_online and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  ) for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  select png into previous from shadowverse_private.paint_submissions where room_id = p_room and actor_id = v_actor;
  if found and previous = p_png then return shadowverse_private.view_room(p_room, v_actor); end if;
  if found or r.phase <> 'creating' then raise exception 'paint_locked' using errcode = '55000'; end if;
  if p_png is null or pg_catalog.length(p_png) not between 64 and 1420000 or p_png !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid_paint' using errcode = '22023';
  end if;
  image_bytes := pg_catalog.decode(p_png, 'base64');
  if substring(image_bytes from 1 for 24) <> pg_catalog.decode('89504e470d0a1a0a0000000d494844520000020000000200', 'hex')
    or substring(image_bytes from pg_catalog.length(image_bytes) - 11) <> pg_catalog.decode('0000000049454e44ae426082', 'hex') then
    raise exception 'invalid_paint' using errcode = '22023';
  end if;
  insert into shadowverse_private.paint_submissions(room_id, actor_id, png) values(p_room, v_actor, p_png);
  all_ready := r.capacity = (select pg_catalog.count(*) from shadowverse_private.paint_submissions where room_id = r.id);
  update shadowverse_private.rooms set revision = revision + 1,
    phase = case when all_ready then 'revealed' else phase end where id = r.id;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_paint_result(p_room uuid, p_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  result jsonb;
begin
  select * into r from shadowverse_private.rooms where id = p_room and paint_online and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  );
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if r.phase <> 'revealed' then raise exception 'paint_hidden' using errcode = '55000'; end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot', pg_catalog.chr(64 + m.slot),
    'name', m.name, 'png', s.png) order by m.slot) into result
  from shadowverse_private.paint_submissions s join shadowverse_private.members m using (room_id, actor_id)
  where s.room_id = p_room;
  return result;
end $$;

revoke all on function public.shadowverse_paint_enable(uuid,text), public.shadowverse_paint_submit(uuid,text,text),
  public.shadowverse_paint_result(uuid,text) from public, anon, authenticated;
grant execute on function public.shadowverse_paint_enable(uuid,text), public.shadowverse_paint_submit(uuid,text,text),
  public.shadowverse_paint_result(uuid,text) to anon, authenticated;
