-- Amplify imposes a 3s query cap for anonymous guests. Validate packed meshes
-- in set-based SQL, without invoking a PL/pgSQL helper for every coordinate.
create or replace function shadowverse_private.publication_check_mesh(data text)
returns void language plpgsql immutable set search_path='' as $$
declare raw bytea:=shadowverse_private.publication_binary(data,5000000);
  v bigint; f bigint;
begin
  if pg_catalog.length(raw)<12 or substring(raw from 1 for 4)<>pg_catalog.convert_to('SV1M','UTF8') then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  v:=shadowverse_private.publication_u32(raw,4,true);
  f:=shadowverse_private.publication_u32(raw,8,true);
  if v not between 4 and 100000 or f not between 4 and 200000 or 12+12*(v+f)<>pg_catalog.length(raw) then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  -- IEEE-754 exponent only: same finite/absolute range check as before.
  if exists(select 1 from pg_catalog.generate_series(12,(12+12*v-4)::integer,4) as pos
    where ((pg_catalog.get_byte(raw,pos+3)&127)*2+(pg_catalog.get_byte(raw,pos+2)>>7))>=141)
  or exists(select 1 from pg_catalog.generate_series((12+12*v)::integer,(12+12*(v+f)-4)::integer,4) as pos
    where pg_catalog.get_byte(raw,pos+3)<>0 or
      pg_catalog.get_byte(raw,pos)+256*pg_catalog.get_byte(raw,pos+1)+65536*pg_catalog.get_byte(raw,pos+2)>=v) then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
end $$;

-- The host can complete the stored immutable proposal (also for rounds made
-- before this release). Prior public permission covers sculpture/name and the
-- visual presentation, but never newly authored dedications.
create function public.shadowverse_publication_complete(p_room uuid,p_secret text,p_id uuid,p_digest text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); p shadowverse_private.publications%rowtype;
begin
  if not exists(select 1 from shadowverse_private.rooms where id=p_room and host_id=actor and mode='sculpture') then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  select * into p from shadowverse_private.publications where id=p_id and room_id=p_room for update;
  if not found then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  if p.withdrawn_at is not null or p.author_count<>(select count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id)
    or p_digest is distinct from pg_catalog.encode(p.digest,'hex') then
    raise exception 'publication_locked' using errcode='55000';
  end if;
  update shadowverse_private.publication_authors a set approved=true where a.publication_id=p.id and
    (a.actor_id=actor or (p.story='' and exists(select 1 from shadowverse_private.sculpt_public_permission c
      where c.room_id=p_room and c.round=p.round and c.actor_id=a.actor_id)));
  if p.published_at is null and p.author_count=(select count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id and a.approved) then
    update shadowverse_private.publications set published_at=pg_catalog.clock_timestamp() where id=p.id returning * into p;
  end if;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

create function public.shadowverse_publication_publish_sculpture(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text,p_story text,p_presentation text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare proposal jsonb;
begin
  if not exists(select 1 from shadowverse_private.rooms where id=p_room and mode='sculpture') then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  proposal:=public.shadowverse_publication_propose_presentation(p_room,p_secret,p_round,p_title,p_artifact,p_thumbnail,p_story,p_presentation);
  return public.shadowverse_publication_complete(p_room,p_secret,(proposal->>'id')::uuid,proposal->>'digest');
end $$;
revoke all on function public.shadowverse_publication_complete(uuid,text,uuid,text),public.shadowverse_publication_publish_sculpture(uuid,text,integer,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_complete(uuid,text,uuid,text),public.shadowverse_publication_publish_sculpture(uuid,text,integer,text,text,text,text,text) to anon,authenticated;
