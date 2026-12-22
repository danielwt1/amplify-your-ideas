-- Seal each sculpture contribution to a member and round, without revealing
-- the payload before all participants have submitted. No client table grants.
create table shadowverse_private.sculpt_submissions (
  room_id uuid not null,
  round integer not null check (round > 0),
  actor_id text not null,
  project text not null check (octet_length(project) between 1 and 2000000),
  digest bytea not null check (octet_length(digest) = 32),
  primary key (room_id, round, actor_id),
  foreign key (room_id, actor_id) references shadowverse_private.members(room_id, actor_id) on delete cascade
);
create index sculpt_submissions_member_idx on shadowverse_private.sculpt_submissions(room_id, actor_id);
alter table shadowverse_private.sculpt_submissions enable row level security;
revoke all on shadowverse_private.sculpt_submissions from public, anon, authenticated;

-- Reject malformed geometry envelopes, impossible dimensions/poses, empty
-- material, and excessive decoded occupancy on the server. Full surface
-- reconstruction remains the geometry engine's responsibility on clients.
create function shadowverse_private.sculpt_vec(v jsonb, lo numeric, hi numeric, whole boolean default false)
returns boolean language plpgsql immutable set search_path = '' as $$
declare entry jsonb; n numeric;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'array' then return false; end if;
  if pg_catalog.jsonb_array_length(v) <> 3 then return false; end if;
  for entry in select value from pg_catalog.jsonb_array_elements(v) loop
    if pg_catalog.jsonb_typeof(entry) is distinct from 'number' then return false; end if;
    n := (entry #>> '{}')::numeric;
    if n < lo or n > hi or (whole and n <> pg_catalog.trunc(n)) then return false; end if;
  end loop;
  return true;
end $$;

-- Match JS string.length (UTF-16 units), not PostgreSQL character count. A
-- project accepted here must also decode in every participant's workshop.
create function shadowverse_private.sculpt_text(v jsonb, nonblank boolean default false)
returns boolean language plpgsql immutable set search_path = '' as $$
declare t text; supplementary integer;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'string' then return false; end if;
  t := v #>> '{}';
  if pg_catalog.char_length(t) not between 1 and 80 then return false; end if;
  select pg_catalog.count(*) into supplementary from pg_catalog.regexp_split_to_table(t, '') as ch
    where pg_catalog.ascii(ch) > 65535;
  if pg_catalog.char_length(t) + supplementary > 80 then return false; end if;
  -- The ECMAScript trim set, including Unicode spaces and the BOM.
  return not nonblank or pg_catalog.translate(t, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF', '') <> '';
end $$;

create function shadowverse_private.sculpt_grid_cells(v jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare pitch numeric;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'object'
    or not shadowverse_private.sculpt_vec(v->'dimensions', 1, 128, true)
    or not shadowverse_private.sculpt_vec(v->'origin', -160, 160)
    or pg_catalog.jsonb_typeof(v->'pitch') is distinct from 'number' then
    raise exception 'invalid_sculpture' using errcode = '22023';
  end if;
  pitch := (v->>'pitch')::numeric;
  if pitch < .02 or pitch > 8 then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
  return (v->'dimensions'->>0)::numeric::integer * (v->'dimensions'->>1)::numeric::integer * (v->'dimensions'->>2)::numeric::integer;
end $$;

create function shadowverse_private.sculpt_binary(v jsonb, expected integer default null)
returns bytea language plpgsql immutable set search_path = '' as $$
declare encoded text; raw bytea;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'string' then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
  encoded := v #>> '{}';
  if (expected is not null and pg_catalog.length(encoded) <> ((expected + 2) / 3) * 4)
    or encoded !~ '^[A-Za-z0-9+/]*={0,2}$' then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
  raw := pg_catalog.decode(encoded, 'base64');
  if expected is not null and pg_catalog.length(raw) <> expected then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
  return raw;
end $$;

create function shadowverse_private.check_sculpt_project(p_project text)
returns void language plpgsql immutable set search_path = '' as $$
declare
  value jsonb; piece jsonb; ref jsonb; ids text[] := array[]::text[];
  cells integer; total_cells integer := 0; ref_cells integer; raw bytea;
  axis integer; n numeric; cur_grid jsonb; ref_grid jsonb;
  pos integer; count_read integer; block integer; block_len integer;
  repeat_block boolean; sample integer; sample_bytes integer; negative_sample boolean;
  tags bytea; tag_sample integer; tag_byte integer; tag_shift integer; tag_code integer;
  root_count integer; distinct_roots integer; roots_ok boolean;
begin
  if p_project is null or pg_catalog.octet_length(p_project) not between 1 and 2000000 then
    raise exception 'invalid_sculpture' using errcode = '22023';
  end if;
  value := p_project::jsonb;
  if pg_catalog.jsonb_typeof(value) is distinct from 'object' or value->'version' is distinct from '1'::jsonb
    or pg_catalog.jsonb_typeof(value->'pieces') is distinct from 'array' then
    raise exception 'invalid_sculpture' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(value->'pieces') not between 1 and 24 then
    raise exception 'invalid_sculpture' using errcode = '22023';
  end if;
  for piece in select item from pg_catalog.jsonb_array_elements(value->'pieces') as p(item) loop
    if pg_catalog.jsonb_typeof(piece) is distinct from 'object'
      or not shadowverse_private.sculpt_text(piece->'id') or piece->>'id' = any(ids)
      or pg_catalog.jsonb_typeof(piece->'shape') is distinct from 'string'
      or piece->>'shape' not in ('sphere','cube','cylinder','cone','torus')
      or not shadowverse_private.sculpt_vec(piece->'position', -40, 40)
      or not shadowverse_private.sculpt_vec(piece->'rotation', -25.132741228718345, 25.132741228718345)
      or not shadowverse_private.sculpt_vec(piece->'scale', .1, 8)
      or (piece ? 'name' and not shadowverse_private.sculpt_text(piece->'name', true))
      or (piece ? 'group' and not shadowverse_private.sculpt_text(piece->'group', true))
      or (piece ? 'baseSize' and not shadowverse_private.sculpt_vec(piece->'baseSize', .1, 16)) then
      raise exception 'invalid_sculpture' using errcode = '22023';
    end if;
    ids := pg_catalog.array_append(ids, piece->>'id');
    cells := 21952;
    if piece ? 'grid' then
      cur_grid := piece->'grid';
      cells := shadowverse_private.sculpt_grid_cells(cur_grid);
      raw := shadowverse_private.sculpt_binary(piece->'clay', (cells + 7) / 8);
      -- Packed cells use low bits first; do not count unused high padding bits.
      if (cells % 8) <> 0 then
        raw := pg_catalog.set_byte(raw, pg_catalog.length(raw)-1,
          pg_catalog.get_byte(raw, pg_catalog.length(raw)-1) & ((1 << (cells % 8)) - 1));
      end if;
      if pg_catalog.encode(raw, 'hex') !~ '[1-9a-f]' then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
    elsif piece ? 'clay' then
      if pg_catalog.jsonb_typeof(piece->'clay') is distinct from 'string'
        or pg_catalog.length(piece->>'clay') <> cells or (piece->>'clay') ~ '[^01]'
        or (piece->>'clay') !~ '1' then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
    end if;
    total_cells := total_cells + cells;
    -- This is an online transport/decoding budget, not the workshop size cap.
    if total_cells > 2097152 then raise exception 'invalid_sculpture' using errcode = '22023'; end if;

    if piece ? 'surfaceReference' then
      ref := piece->'surfaceReference';
      if not (piece ? 'grid') or piece ? 'baseSize' or pg_catalog.jsonb_typeof(ref) is distinct from 'object' then
        raise exception 'invalid_sculpture' using errcode = '22023';
      end if;
      ref_grid := ref->'grid';
      ref_cells := shadowverse_private.sculpt_grid_cells(ref_grid);
      if pg_catalog.abs((ref_grid->>'pitch')::numeric - (cur_grid->>'pitch')::numeric) > 0.000000001 then
        raise exception 'invalid_sculpture' using errcode = '22023';
      end if;
      for axis in 0..2 loop
        n := ((ref_grid->'origin'->>axis)::numeric - (cur_grid->'origin'->>axis)::numeric) / (cur_grid->>'pitch')::numeric;
        if n < -0.0000001 or pg_catalog.abs(n - pg_catalog.round(n)) > 0.000001
          or pg_catalog.round(n) + (ref_grid->'dimensions'->>axis)::numeric > (cur_grid->'dimensions'->>axis)::numeric then
          raise exception 'invalid_sculpture' using errcode = '22023';
        end if;
      end loop;
      raw := shadowverse_private.sculpt_binary(ref->'encoded');
      tags := null;
      if ref ? 'tags' then tags := shadowverse_private.sculpt_binary(ref->'tags', (ref_cells*3+7)/8); end if;
      pos := 0; count_read := 0; negative_sample := false;
      -- Validate RLE/literal structure and signed quantized band range, without
      -- allocating a decompressed reference or a render mesh inside PostgreSQL.
      while pos < pg_catalog.length(raw) loop
        if pos + 2 > pg_catalog.length(raw) then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
        block := pg_catalog.get_byte(raw,pos) + (pg_catalog.get_byte(raw,pos+1) << 8);
        pos := pos+2; block_len := block & 32767; repeat_block := (block & 32768) <> 0;
        sample_bytes := case when repeat_block then 2 else block_len*2 end;
        if block_len < 1 or count_read + block_len > ref_cells or pos + sample_bytes > pg_catalog.length(raw) then
          raise exception 'invalid_sculpture' using errcode = '22023';
        end if;
        for axis in 1..sample_bytes/2 loop
          sample := pg_catalog.get_byte(raw,pos) + (pg_catalog.get_byte(raw,pos+1) << 8);
          if sample >= 32768 then sample := sample-65536; end if;
          if sample = 0 or pg_catalog.abs(sample) > 8192 then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
          negative_sample := negative_sample or sample < 0;
          if tags is not null then
            -- Decode three-bit provenance tags directly in the packed band.
            -- They must be known codes and agree with distance sign, just as
            -- decodePieces requires on the receiving client.
            for tag_sample in (case when repeat_block then count_read else count_read+axis-1 end)
              .. (case when repeat_block then count_read+block_len-1 else count_read+axis-1 end) loop
              tag_byte := tag_sample*3/8; tag_shift := (tag_sample*3)%8;
              tag_code := pg_catalog.get_byte(tags,tag_byte);
              if tag_shift > 5 then tag_code := tag_code | (pg_catalog.get_byte(tags,tag_byte+1) << 8); end if;
              tag_code := (tag_code >> tag_shift) & 7;
              if tag_code > 4 or (tag_code <> 0) <> (sample < 0) then
                raise exception 'invalid_sculpture' using errcode = '22023';
              end if;
            end loop;
          end if;
          pos := pos+2;
        end loop;
        count_read := count_read+block_len;
      end loop;
      if count_read <> ref_cells or not negative_sample then raise exception 'invalid_sculpture' using errcode = '22023'; end if;
      if ref ? 'roots' then
        raw := shadowverse_private.sculpt_binary(ref->'roots');
        root_count := pg_catalog.length(raw)/6;
        if pg_catalog.length(raw)%6 <> 0 or root_count > ref_cells*7 then
          raise exception 'invalid_sculpture' using errcode = '22023';
        end if;
        -- Set aggregate avoids a quadratic duplicate-key scan.
        select pg_catalog.count(distinct key), pg_catalog.bool_and(key < ref_cells*27 and fraction between 1 and 65534)
          into distinct_roots, roots_ok
        from (
          select pg_catalog.get_byte(raw,i)::bigint + (pg_catalog.get_byte(raw,i+1)::bigint << 8)
            + (pg_catalog.get_byte(raw,i+2)::bigint << 16) + (pg_catalog.get_byte(raw,i+3)::bigint << 24) as key,
            pg_catalog.get_byte(raw,i+4) + (pg_catalog.get_byte(raw,i+5) << 8) as fraction
          from pg_catalog.generate_series(0,pg_catalog.length(raw)-6,6) as i
        ) as edges;
        if distinct_roots <> root_count or (root_count > 0 and not roots_ok) then
          raise exception 'invalid_sculpture' using errcode = '22023';
        end if;
      end if;
    end if;
  end loop;
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
  raise exception 'invalid_sculpture' using errcode = '22023';
end $$;

revoke all on function shadowverse_private.sculpt_vec(jsonb,numeric,numeric,boolean),
  shadowverse_private.sculpt_text(jsonb,boolean),
  shadowverse_private.sculpt_grid_cells(jsonb), shadowverse_private.sculpt_binary(jsonb,integer),
  shadowverse_private.check_sculpt_project(text) from public, anon, authenticated;

-- Preserve the existing paint projection and add only sealed sculpture status.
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
      left join shadowverse_private.paint_submissions paint using (room_id, actor_id)
      left join shadowverse_private.sculpt_submissions sculpt
        on sculpt.room_id = m.room_id and sculpt.actor_id = m.actor_id and sculpt.round = r.round
      where m.room_id = r.id), 'previousRounds', '[]'::jsonb)
    || case when r.paint_online then '{"paintOnline":true}'::jsonb else '{}'::jsonb end
    || case when r.sculpt_online then '{"sculptOnline":true}'::jsonb else '{}'::jsonb end
  into result
  from shadowverse_private.rooms r join shadowverse_private.members me on me.room_id = r.id and me.actor_id = p_actor
  where r.id = p_room;
  if result is null then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  return result;
end $$;

create function public.shadowverse_sculpt_submit(p_room uuid, p_secret text, p_round integer, p_project text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor text := shadowverse_private.paint_actor(p_room, p_secret);
  r shadowverse_private.rooms%rowtype;
  previous text;
  all_ready boolean;
begin
  select * into r from shadowverse_private.rooms where id = p_room and sculpt_online and mode = 'sculpture' and exists (
    select 1 from shadowverse_private.members where room_id = p_room and actor_id = v_actor
  ) for update;
  if not found then raise exception 'room_inaccessible' using errcode = '42501'; end if;
  if p_round is null or p_round < 1 or p_round <> r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  select project into previous from shadowverse_private.sculpt_submissions
    where room_id = p_room and actor_id = v_actor and round = p_round;
  if found and previous = p_project then return shadowverse_private.view_room(p_room, v_actor); end if;
  if found or r.phase <> 'creating' then raise exception 'sculpture_locked' using errcode = '55000'; end if;
  perform shadowverse_private.check_sculpt_project(p_project);
  insert into shadowverse_private.sculpt_submissions(room_id, round, actor_id, project, digest)
    values(p_room, p_round, v_actor, p_project, pg_catalog.sha256(pg_catalog.convert_to(p_project, 'UTF8')));
  all_ready := r.capacity = (select pg_catalog.count(*) from shadowverse_private.sculpt_submissions
    where room_id = p_room and round = p_round);
  update shadowverse_private.rooms set revision = revision + 1,
    phase = case when all_ready then 'revealed' else phase end where id = p_room;
  return shadowverse_private.view_room(p_room, v_actor);
end $$;

create function public.shadowverse_sculpt_result(p_room uuid, p_secret text, p_round integer)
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
  if p_round is null or p_round < 1 or p_round <> r.round then raise exception 'round_mismatch' using errcode = '55000'; end if;
  if r.phase <> 'revealed' then raise exception 'sculpture_hidden' using errcode = '55000'; end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot', pg_catalog.chr(64 + m.slot),
    'name', m.name, 'project', s.project) order by m.slot) into result
  from shadowverse_private.sculpt_submissions s join shadowverse_private.members m using (room_id, actor_id)
  where s.room_id = p_room and s.round = p_round;
  return result;
end $$;

revoke all on function public.shadowverse_sculpt_submit(uuid,text,integer,text),
  public.shadowverse_sculpt_result(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.shadowverse_sculpt_submit(uuid,text,integer,text),
  public.shadowverse_sculpt_result(uuid,text,integer) to anon, authenticated;
