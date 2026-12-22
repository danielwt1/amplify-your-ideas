-- Store only the current confirmed private draft for each active participant.
-- No table reads or writes are granted to browser roles.
create table shadowverse_private.drafts (
  room_id uuid not null,
  actor_id text not null,
  round integer not null check (round between 1 and 10),
  version integer not null check (version > 0),
  payload text not null check (octet_length(payload) between 1 and 2000000),
  primary key (room_id,round,actor_id),
  foreign key (room_id,actor_id) references shadowverse_private.members(room_id,actor_id) on delete cascade
);
create index drafts_member_idx on shadowverse_private.drafts(room_id,actor_id);
alter table shadowverse_private.drafts enable row level security;
revoke all on shadowverse_private.drafts from public, anon, authenticated;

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
      'hasDraft', (paint.actor_id is not null or sculpt.actor_id is not null or draft.actor_id is not null))
      order by m.slot) from shadowverse_private.members m
      left join shadowverse_private.paint_submissions paint
        on paint.room_id = m.room_id and paint.actor_id = m.actor_id and paint.round = r.round
      left join shadowverse_private.sculpt_submissions sculpt
        on sculpt.room_id = m.room_id and sculpt.actor_id = m.actor_id and sculpt.round = r.round
      left join shadowverse_private.drafts draft
        on draft.room_id = m.room_id and draft.actor_id = m.actor_id and draft.round = r.round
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


-- The current authenticated actor is implicit; callers cannot request other
-- slots. The room row serializes draft writes with submission and advancement.
create function public.shadowverse_draft_get(p_room uuid,p_secret text,p_round integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype;
  d shadowverse_private.drafts%rowtype;
begin
  select * into r from shadowverse_private.rooms where id=p_room
    and (paint_online or sculpt_online) and exists (
      select 1 from shadowverse_private.members where room_id=p_room and actor_id=v_actor);
  if not found then raise exception 'room_inaccessible' using errcode='42501'; end if;
  if p_round is null or p_round <> r.round or p_round < 1 then
    raise exception 'round_mismatch' using errcode='55000'; end if;
  if r.phase <> 'creating' or exists (select 1 from shadowverse_private.paint_submissions
    where room_id=p_room and actor_id=v_actor and round=p_round)
    or exists (select 1 from shadowverse_private.sculpt_submissions
    where room_id=p_room and actor_id=v_actor and round=p_round) then
    raise exception 'draft_locked' using errcode='55000'; end if;
  select * into d from shadowverse_private.drafts where room_id=p_room and actor_id=v_actor and round=p_round;
  return pg_catalog.jsonb_build_object('version',coalesce(d.version,0),'payload',d.payload);
end $$;

create function public.shadowverse_draft_put(p_room uuid,p_secret text,p_round integer,p_expected integer,p_payload text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype;
  d shadowverse_private.drafts%rowtype;
  parsed jsonb;
begin
  select * into r from shadowverse_private.rooms where id=p_room
    and (paint_online or sculpt_online) and exists (
      select 1 from shadowverse_private.members where room_id=p_room and actor_id=v_actor) for update;
  if not found then raise exception 'room_inaccessible' using errcode='42501'; end if;
  if p_round is null or p_round <> r.round or p_round < 1 then
    raise exception 'round_mismatch' using errcode='55000'; end if;
  if r.phase <> 'creating' or exists (select 1 from shadowverse_private.paint_submissions
    where room_id=p_room and actor_id=v_actor and round=p_round)
    or exists (select 1 from shadowverse_private.sculpt_submissions
    where room_id=p_room and actor_id=v_actor and round=p_round) then
    raise exception 'draft_locked' using errcode='55000'; end if;
  if p_payload is null or pg_catalog.octet_length(p_payload) not between 1 and 2000000
    or p_expected is null or p_expected < 0 then
    raise exception 'invalid_draft' using errcode='22023'; end if;
  begin
    parsed:=p_payload::jsonb;
  exception when invalid_text_representation then
    raise exception 'invalid_draft' using errcode='22023';
  end;
  -- Private draft data is never interpreted by another participant. A stricter
  -- project decoder runs on restore; final sealing has separate validation.
  if pg_catalog.jsonb_typeof(parsed) is distinct from 'object'
      or (r.mode='painting' and pg_catalog.jsonb_typeof(parsed->'layers') is distinct from 'object'
        and pg_catalog.jsonb_typeof(parsed->'canvases') is distinct from 'array')
      or (r.mode='sculpture' and (parsed->'version' is distinct from '1'::jsonb
        or pg_catalog.jsonb_typeof(parsed->'pieces') is distinct from 'array')) then
    raise exception 'invalid_draft' using errcode='22023';
  end if;
  select * into d from shadowverse_private.drafts where room_id=p_room and actor_id=v_actor and round=p_round;
  -- Lost ACK retry is safe even if another device already sent this exact payload.
  if d.payload = p_payload then return pg_catalog.jsonb_build_object('version',d.version); end if;
  if coalesce(d.version,0) <> p_expected then raise exception 'draft_conflict' using errcode='55000'; end if;
  insert into shadowverse_private.drafts(room_id,actor_id,round,version,payload)
    values(p_room,v_actor,p_round,p_expected+1,p_payload)
    on conflict (room_id,round,actor_id) do update set version=excluded.version,payload=excluded.payload;
  -- Public room projection only changes on the first draft; later versions
  -- do not expose editing frequency or any payload to other participants.
  if p_expected=0 then update shadowverse_private.rooms set revision=revision+1 where id=p_room; end if;
  return pg_catalog.jsonb_build_object('version',p_expected+1);
end $$;

-- Once an immutable final submission exists, the working draft is no longer
-- necessary. It is deleted in the same transaction with the same room lock.
create function shadowverse_private.discard_sealed_draft() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from shadowverse_private.drafts where room_id=new.room_id and actor_id=new.actor_id and round=new.round;
  return new;
end $$;
create trigger discard_paint_draft after insert on shadowverse_private.paint_submissions
  for each row execute function shadowverse_private.discard_sealed_draft();
create trigger discard_sculpt_draft after insert on shadowverse_private.sculpt_submissions
  for each row execute function shadowverse_private.discard_sealed_draft();
revoke all on function shadowverse_private.discard_sealed_draft() from public,anon,authenticated;
revoke all on function public.shadowverse_draft_get(uuid,text,integer),
  public.shadowverse_draft_put(uuid,text,integer,integer,text) from public,anon,authenticated;
grant execute on function public.shadowverse_draft_get(uuid,text,integer),
  public.shadowverse_draft_put(uuid,text,integer,integer,text) to anon,authenticated;
