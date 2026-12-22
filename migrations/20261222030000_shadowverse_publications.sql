-- Only an immutable final-artifact proposal (never the editable source projects)
-- can be published, with explicit consent from every snapshotted participant.
create table shadowverse_private.publications (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  room_id uuid not null references shadowverse_private.rooms(id) on delete cascade,
  round integer not null check (round > 0),
  mode text not null check (mode in ('painting','sculpture')),
  title text not null check (pg_catalog.char_length(title) between 1 and 80),
  artifact text not null check (pg_catalog.octet_length(artifact) between 1 and 5000000),
  thumbnail text not null check (pg_catalog.octet_length(thumbnail) between 1 and 100000),
  digest bytea not null check (pg_catalog.octet_length(digest) = 32),
  author_count integer not null check (author_count between 2 and 4),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  published_at timestamptz,
  withdrawn_at timestamptz,
  unique(room_id, round),
  unique(id, room_id)
);
create table shadowverse_private.publication_authors(
  publication_id uuid not null,
  room_id uuid not null,
  actor_id text not null,
  slot integer not null check(slot between 1 and 4),
  name text not null,
  approved boolean not null default false,
  primary key(publication_id,actor_id),
  unique(publication_id,slot),
  foreign key(publication_id, room_id) references shadowverse_private.publications(id, room_id) on delete cascade,
  foreign key(room_id, actor_id) references shadowverse_private.members(room_id, actor_id) on delete cascade
);
create index publications_public_page on shadowverse_private.publications(published_at desc, id desc)
  where published_at is not null and withdrawn_at is null;
create index publication_authors_member on shadowverse_private.publication_authors(room_id,actor_id);
alter table shadowverse_private.publications enable row level security;
alter table shadowverse_private.publication_authors enable row level security;
revoke all on shadowverse_private.publications,shadowverse_private.publication_authors from public,anon,authenticated;

create function shadowverse_private.publication_u32(data bytea, pos integer, little boolean)
returns bigint language sql immutable set search_path = '' as $$
  select case when little then
    pg_catalog.get_byte(data,pos)::bigint + (pg_catalog.get_byte(data,pos+1)::bigint<<8)
    + (pg_catalog.get_byte(data,pos+2)::bigint<<16) + (pg_catalog.get_byte(data,pos+3)::bigint<<24)
  else pg_catalog.get_byte(data,pos+3)::bigint + (pg_catalog.get_byte(data,pos+2)::bigint<<8)
    + (pg_catalog.get_byte(data,pos+1)::bigint<<16) + (pg_catalog.get_byte(data,pos)::bigint<<24)
  end;
$$;

create function shadowverse_private.publication_binary(data text, max_size integer)
returns bytea language plpgsql immutable set search_path = '' as $$
begin
  if data is null or pg_catalog.octet_length(data) not between 1 and max_size
    or data !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  return pg_catalog.decode(data,'base64');
exception when invalid_text_representation or invalid_parameter_value then
  raise exception 'invalid_publication_artifact' using errcode='22023';
end $$;

-- Restrict public PNGs to the pixel data stream, dimensions and chunk boundaries; no text,
-- EXIF, original project files, arbitrary ancillary chunks or trailing bytes.
-- Browser decoding validates the actual compressed pixel stream.
create function shadowverse_private.publication_check_png(data text, side integer, max_size integer)
returns void language plpgsql immutable set search_path = '' as $$
declare raw bytea := shadowverse_private.publication_binary(data,max_size);
pos integer:=8; len bigint; code bytea; found_header boolean:=false; found_data boolean:=false;
begin
  if pg_catalog.length(raw)<45 or substring(raw from 1 for 8)<>pg_catalog.decode('89504e470d0a1a0a','hex') then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  while pos+12 <= pg_catalog.length(raw) loop
    len:=shadowverse_private.publication_u32(raw,pos,false);
    if pos::bigint+len+12>pg_catalog.length(raw) then raise exception 'invalid_publication_artifact' using errcode='22023'; end if;
    code:=substring(raw from pos+5 for 4);
    if not found_header then
      if code<>pg_catalog.convert_to('IHDR','UTF8') or len<>13 or
        shadowverse_private.publication_u32(raw,pos+8,false)<>side or
        shadowverse_private.publication_u32(raw,pos+12,false)<>side or
        pg_catalog.get_byte(raw,pos+16)<>8 or pg_catalog.get_byte(raw,pos+17) not in (2,6) or
        pg_catalog.get_byte(raw,pos+18)<>0 or pg_catalog.get_byte(raw,pos+19)<>0 or pg_catalog.get_byte(raw,pos+20)<>0 then
        raise exception 'invalid_publication_artifact' using errcode='22023';
      end if;
      found_header:=true;
    elsif code=pg_catalog.convert_to('IDAT','UTF8') then
      found_data:=found_data or len>0;
    elsif code=pg_catalog.convert_to('IEND','UTF8') and found_data and len=0 and pos+12=pg_catalog.length(raw) then
      return;
    else raise exception 'invalid_publication_artifact' using errcode='22023';
    end if;
    pos:=pos+len::integer+12;
  end loop;
  raise exception 'invalid_publication_artifact' using errcode='22023';
end $$;

-- SV1M: 4 bytes magic, uint32 vertex count, uint32 triangle count, positions
-- Float32LE x/y/z only and uint32LE triangle indices only. No source IDs,
-- layers, participant geometry, editable clay or opaque metadata.
create function shadowverse_private.publication_check_mesh(data text)
returns void language plpgsql immutable set search_path = '' as $$
declare raw bytea:=shadowverse_private.publication_binary(data,5000000);
v bigint; f bigint; n bigint; pos integer; bits bigint;
begin
  if pg_catalog.length(raw)<12 or substring(raw from 1 for 4)<>pg_catalog.convert_to('SV1M','UTF8') then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  v:=shadowverse_private.publication_u32(raw,4,true);
  f:=shadowverse_private.publication_u32(raw,8,true);
  if v not between 4 and 100000 or f not between 4 and 200000 or 12+12*(v+f)<>pg_catalog.length(raw) then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  for pos in 12..(12+12*v-4)::integer by 4 loop
    -- Finite coordinates less than 16384 in magnitude. Public client also
    -- validates topology and nondegenerate triangles before display.
    bits:=shadowverse_private.publication_u32(raw,pos,true);
    if ((bits>>23)&255)>=141 then raise exception 'invalid_publication_artifact' using errcode='22023'; end if;
  end loop;
  for pos in (12+12*v)::integer..(12+12*(v+f)-4)::integer by 4 loop
    n:=shadowverse_private.publication_u32(raw,pos,true);
    if n>=v then raise exception 'invalid_publication_artifact' using errcode='22023'; end if;
  end loop;
end $$;

-- Membership deletion invalidates an artwork instead of leaving a public
-- publication with absent consent. Withdrawals are terminal and idempotent.
create function shadowverse_private.publication_public(p shadowverse_private.publications)
returns boolean language sql stable set search_path = '' as $$
  select p.published_at is not null and p.withdrawn_at is null and p.author_count =
    (select pg_catalog.count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id and a.approved)
$$;

create function shadowverse_private.publication_summary(p shadowverse_private.publications)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'id',p.id,'title',p.title,'mode',p.mode,'thumbnail',p.thumbnail,'publishedAt',p.published_at,
    'authors',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot',pg_catalog.chr(64+a.slot),'name',a.name) order by a.slot)
      from shadowverse_private.publication_authors a where a.publication_id=p.id))
$$;

create function shadowverse_private.publication_private(p shadowverse_private.publications, actor text, include_artifact boolean)
returns jsonb language sql stable set search_path = '' as $$
  select shadowverse_private.publication_summary(p) || pg_catalog.jsonb_build_object(
    'round',p.round,'digest',pg_catalog.encode(p.digest,'hex'),
    'state',case when p.withdrawn_at is not null or p.author_count<>(select pg_catalog.count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id) then 'withdrawn'
      when shadowverse_private.publication_public(p) then 'published' else 'pending' end,
    'approved',(select pg_catalog.count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id and a.approved),
    'required',p.author_count,
    'myApproval',exists(select 1 from shadowverse_private.publication_authors a where a.publication_id=p.id and a.actor_id=actor and a.approved))
    || case when include_artifact then pg_catalog.jsonb_build_object('artifact',p.artifact) else '{}'::jsonb end
$$;

revoke all on function shadowverse_private.publication_u32(bytea,integer,boolean),
  shadowverse_private.publication_binary(text,integer),
  shadowverse_private.publication_check_png(text,integer,integer),
  shadowverse_private.publication_check_mesh(text),
  shadowverse_private.publication_public(shadowverse_private.publications),
  shadowverse_private.publication_summary(shadowverse_private.publications),
  shadowverse_private.publication_private(shadowverse_private.publications,text,boolean)
  from public,anon,authenticated;

create function public.shadowverse_publication_propose(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype; p shadowverse_private.publications%rowtype;
  t text:=pg_catalog.btrim(p_title); digest bytea;
begin
  select * into r from shadowverse_private.rooms where id=p_room and host_id=actor for update;
  if not found then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  if t is null or pg_catalog.char_length(t) not between 1 and 80 or t~'[[:cntrl:]]' then
    raise exception 'invalid_publication_title' using errcode='22023';
  end if;
  if p_artifact is null or p_thumbnail is null or pg_catalog.octet_length(p_artifact)>5000000 or pg_catalog.octet_length(p_thumbnail)>100000 then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  -- Bind all visible content, including title and thumbnail, to one immutable
  -- proposal. Retrying the exact same request after lost response is safe.
  digest:=pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(t,r.mode,p_artifact,p_thumbnail)::text,'UTF8'));
  select * into p from shadowverse_private.publications where room_id=p_room and round=p_round;
  if found then
    if p.digest<>digest or p.withdrawn_at is not null then raise exception 'publication_locked' using errcode='55000'; end if;
    return shadowverse_private.publication_private(p,actor,true);
  end if;
  if r.phase<>'revealed' or r.round<>p_round or p_round<1 or
    r.capacity<>(select pg_catalog.count(*) from shadowverse_private.members where room_id=p_room) or
    not (r.paint_online or r.sculpt_online) then
    raise exception 'publication_not_revealed' using errcode='55000';
  end if;
  if r.mode='painting' then perform shadowverse_private.publication_check_png(p_artifact,512,1500000);
  else perform shadowverse_private.publication_check_mesh(p_artifact); end if;
  perform shadowverse_private.publication_check_png(p_thumbnail,128,100000);
  insert into shadowverse_private.publications(room_id,round,mode,title,artifact,thumbnail,digest,author_count)
    values(p_room,p_round,r.mode,t,p_artifact,p_thumbnail,digest,r.capacity) returning * into p;
  insert into shadowverse_private.publication_authors(publication_id,room_id,actor_id,slot,name)
    select p.id,p_room,m.actor_id,m.slot,m.name from shadowverse_private.members m where m.room_id=p_room;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

create function public.shadowverse_publication_status(p_room uuid,p_secret text,p_round integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); p shadowverse_private.publications%rowtype;
begin
  if not exists(select 1 from shadowverse_private.members where room_id=p_room and actor_id=actor) then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  select * into p from shadowverse_private.publications where room_id=p_room and round=p_round;
  if not found then return null; end if;
  if not exists(select 1 from shadowverse_private.publication_authors a where a.publication_id=p.id and a.actor_id=actor) then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

create function public.shadowverse_publication_consent(p_room uuid,p_secret text,p_id uuid,p_digest text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); p shadowverse_private.publications%rowtype;
begin
  select * into p from shadowverse_private.publications where id=p_id and room_id=p_room and exists(
    select 1 from shadowverse_private.publication_authors a where a.publication_id=p_id and a.actor_id=actor) for update;
  if not found then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  if p.withdrawn_at is not null or p.author_count<>(select pg_catalog.count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id)
    or p_digest is distinct from pg_catalog.encode(p.digest,'hex') then
    raise exception 'publication_locked' using errcode='55000';
  end if;
  update shadowverse_private.publication_authors set approved=true where publication_id=p.id and actor_id=actor;
  if p.published_at is null and p.author_count=(select pg_catalog.count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id and a.approved) then
    update shadowverse_private.publications set published_at=pg_catalog.clock_timestamp() where id=p.id returning * into p;
  end if;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

create function public.shadowverse_publication_withdraw(p_room uuid,p_secret text,p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); p shadowverse_private.publications%rowtype;
begin
  select * into p from shadowverse_private.publications where id=p_id and room_id=p_room and exists(
    select 1 from shadowverse_private.publication_authors a where a.publication_id=p_id and a.actor_id=actor) for update;
  if not found then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  update shadowverse_private.publications set withdrawn_at=coalesce(withdrawn_at,pg_catalog.clock_timestamp()) where id=p.id returning * into p;
  return shadowverse_private.publication_private(p,actor,false);
end $$;

-- Keep an author's old publications manageable even when a new round starts.
create function public.shadowverse_publication_mine(p_room uuid,p_secret text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); result jsonb;
begin
  if not exists(select 1 from shadowverse_private.members where room_id=p_room and actor_id=actor) then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(shadowverse_private.publication_private(p,actor,false) order by p.round desc),'[]'::jsonb) into result
    from (select a.* from shadowverse_private.publications a where a.room_id=p_room and exists(
      select 1 from shadowverse_private.publication_authors b where b.publication_id=a.id and b.actor_id=actor) order by a.round desc limit 50) p;
  return result;
end $$;

-- Public cursor is the opaque id from the previous list page. Query the same
-- key even after withdrawal so pagination doesn't skip or replay rows.
create function public.shadowverse_publication_list(p_after uuid,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cursor_at timestamptz; data jsonb; lim integer:=p_limit;
begin
  if lim is null or lim not between 1 and 12 then raise exception 'invalid_publication_page' using errcode='22023'; end if;
  if p_after is not null then
    select published_at into cursor_at from shadowverse_private.publications where id=p_after;
    if not found or cursor_at is null then raise exception 'invalid_publication_page' using errcode='22023'; end if;
  end if;
  select coalesce(pg_catalog.jsonb_agg(shadowverse_private.publication_summary(p) order by p.published_at desc,p.id desc),'[]'::jsonb) into data
    from (select a.* from shadowverse_private.publications a where shadowverse_private.publication_public(a)
      and (p_after is null or (a.published_at,a.id)<(cursor_at,p_after))
      order by a.published_at desc,a.id desc limit lim+1) p;
  return pg_catalog.jsonb_build_object('items',case when pg_catalog.jsonb_array_length(data)>lim then data-(lim) else data end,
    'next',case when pg_catalog.jsonb_array_length(data)>lim then data->(lim-1)->>'id' else null end);
end $$;

create function public.shadowverse_publication_get(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select shadowverse_private.publication_summary(p) || pg_catalog.jsonb_build_object('artifact',p.artifact)
  from shadowverse_private.publications p where p.id=p_id and shadowverse_private.publication_public(p)
$$;

revoke all on function public.shadowverse_publication_propose(uuid,text,integer,text,text,text),
  public.shadowverse_publication_status(uuid,text,integer),
  public.shadowverse_publication_consent(uuid,text,uuid,text),public.shadowverse_publication_withdraw(uuid,text,uuid),
  public.shadowverse_publication_mine(uuid,text), public.shadowverse_publication_list(uuid,integer),
  public.shadowverse_publication_get(uuid) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_propose(uuid,text,integer,text,text,text),
  public.shadowverse_publication_status(uuid,text,integer),
  public.shadowverse_publication_consent(uuid,text,uuid,text),public.shadowverse_publication_withdraw(uuid,text,uuid),
  public.shadowverse_publication_mine(uuid,text), public.shadowverse_publication_list(uuid,integer),
  public.shadowverse_publication_get(uuid) to anon,authenticated;
