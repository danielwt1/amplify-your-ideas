-- Version each sealed painting exactly like sculptures. A stale or retried
-- submission must always target the explicit round it was prepared for.
alter table shadowverse_private.paint_submissions
  add column round integer not null default 1 check (round > 0),
  drop constraint paint_submissions_pkey,
  add primary key (room_id, round, actor_id);
alter table shadowverse_private.paint_submissions alter column round drop default;
create index paint_submissions_member_idx on shadowverse_private.paint_submissions(room_id, actor_id);

-- Only revealed rounds may advance, so [1, round) is the contiguous history.
-- Keep result reads member-authorized, including previous results, and check
-- the roster still contains every contribution (e.g. after account deletion).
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
      'ready', (paint.actor_id is not null or sculpt.actor_id is not null),
      'hasDraft', (paint.actor_id is not null or sculpt.actor_id is not null))
      order by m.slot) from shadowverse_private.members m
      left join shadowverse_private.paint_submissions paint
        on paint.room_id = m.room_id and paint.actor_id = m.actor_id and paint.round = r.round
      left join shadowverse_private.sculpt_submissions sculpt
        on sculpt.room_id = m.room_id and sculpt.actor_id = m.actor_id and sculpt.round = r.round
      where m.room_id = r.id),
    'previousRounds', coalesce((select pg_catalog.jsonb_agg(n order by n)
      from pg_catalog.generate_series(1, r.round-1) n), '[]'::jsonb))
    || case when r.paint_online then '{"paintOnline":true}'::jsonb else '{}'::jsonb end
    || case when r.sculpt_online then '{"sculptOnline":true}'::jsonb else '{}'::jsonb end
  into result
  from shadowverse_private.rooms r join shadowverse_private.members me on me.room_id = r.id and me.actor_id = p_actor
  where r.id = p_room;
  if result is null then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return result;
end $$;

create function public.shadowverse_next_round(p_room uuid, p_secret text, p_round integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
begin
  select * into r from shadowverse_private.rooms
    where id = p_room and host_id = v_actor and (paint_online or sculpt_online) for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if p_round is null or p_round < 1 or p_round > 10 then raise exception 'round_mismatch' using errcode = '55000'; end if;
  -- A lost response / double click may be retried without advancing twice,
  -- even if the next round itself has already been revealed.
  if r.round = p_round + 1 then return shadowverse_private.view_room(p_room,v_actor); end if;
  if p_round <> r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  if r.phase <> 'revealed' then raise exception 'round_not_revealed' using errcode = '55000'; end if;
  if r.round >= 10 then raise exception 'round_limit' using errcode = '55000'; end if;
  if r.capacity <> (select pg_catalog.count(*) from shadowverse_private.members where room_id = p_room) then
    raise exception 'room_not_ready' using errcode = '55000';
  end if;
  update shadowverse_private.rooms set phase = 'creating', round = round+1, revision = revision+1 where id = p_room;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_paint_submit(p_room uuid, p_secret text, p_round integer, p_png text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  previous text;
  image_bytes bytea;
  all_ready boolean;
begin
  select * into r from shadowverse_private.rooms where id = p_room and paint_online and mode = 'painting' and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  ) for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if p_round is null or p_round < 1 or p_round <> r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  select png into previous from shadowverse_private.paint_submissions where room_id = p_room and actor_id = v_actor and round = p_round;
  if found and previous = p_png then return shadowverse_private.view_room(p_room, v_actor); end if;
  if found or r.phase <> 'creating' then raise exception 'paint_locked' using errcode = '55000'; end if;
  if p_png is null or pg_catalog.length(p_png) not between 64 and 1420000 or p_png !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid_paint' using errcode = '22023';
  end if;
  begin
    image_bytes := pg_catalog.decode(p_png, 'base64');
  exception when invalid_parameter_value then
    raise exception 'invalid_paint' using errcode = '22023';
  end;
  if pg_catalog.length(image_bytes) < 36 or substring(image_bytes from 1 for 24) <> pg_catalog.decode('89504e470d0a1a0a0000000d494844520000020000000200', 'hex')
    or substring(image_bytes from pg_catalog.length(image_bytes) - 11) <> pg_catalog.decode('0000000049454e44ae426082', 'hex') then
    raise exception 'invalid_paint' using errcode = '22023';
  end if;
  insert into shadowverse_private.paint_submissions(room_id, round, actor_id, png) values(p_room, p_round, v_actor, p_png);
  all_ready := r.capacity = (select pg_catalog.count(*) from shadowverse_private.paint_submissions where room_id = r.id and round = p_round);
  update shadowverse_private.rooms set revision = revision + 1,
    phase = case when all_ready then 'revealed' else phase end where id = r.id;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_paint_result(p_room uuid, p_secret text, p_round integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  result jsonb;
begin
  select * into r from shadowverse_private.rooms where id = p_room and paint_online and mode = 'painting' and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  );
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if p_round is null or p_round < 1 or p_round > r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  if p_round = r.round and r.phase <> 'revealed' then raise exception 'paint_hidden' using errcode = '55000'; end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot', pg_catalog.chr(64 + m.slot),
    'name', m.name, 'png', s.png) order by m.slot) into result
  from shadowverse_private.paint_submissions s join shadowverse_private.members m using (room_id, actor_id)
  where s.room_id = p_room and s.round = p_round;
  if result is null or pg_catalog.jsonb_array_length(result) <> r.capacity then
    raise exception 'round_unavailable' using errcode = '55000';
  end if;
  return result;
end $$;

-- Compatibility with previous browser bundles: round-less requests can ONLY
-- refer to round 1, never accidentally mutate the new work.
create or replace function public.shadowverse_paint_submit(p_room uuid,p_secret text,p_png text)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select public.shadowverse_paint_submit(p_room,p_secret,1,p_png)
$$;
create or replace function public.shadowverse_paint_result(p_room uuid,p_secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.shadowverse_paint_result(p_room,p_secret,1)
$$;

create or replace function public.shadowverse_sculpt_result(p_room uuid, p_secret text, p_round integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  result jsonb;
begin
  select * into r from shadowverse_private.rooms where id = p_room and sculpt_online and mode = 'sculpture' and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  );
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if p_round is null or p_round < 1 or p_round > r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  if p_round = r.round and r.phase <> 'revealed' then raise exception 'sculpture_hidden' using errcode = '55000'; end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot', pg_catalog.chr(64 + m.slot),
    'name', m.name, 'project', s.project) order by m.slot) into result
  from shadowverse_private.sculpt_submissions s join shadowverse_private.members m using (room_id, actor_id)
  where s.room_id = p_room and s.round = p_round;
  if result is null or pg_catalog.jsonb_array_length(result) <> r.capacity then
    raise exception 'round_unavailable' using errcode = '55000';
  end if;
  return result;
end $$;

revoke all on function public.shadowverse_next_round(uuid,text,integer),
  public.shadowverse_paint_submit(uuid,text,integer,text), public.shadowverse_paint_result(uuid,text,integer)
  from public, anon, authenticated;
grant execute on function public.shadowverse_next_round(uuid,text,integer),
  public.shadowverse_paint_submit(uuid,text,integer,text), public.shadowverse_paint_result(uuid,text,integer)
  to anon, authenticated;
