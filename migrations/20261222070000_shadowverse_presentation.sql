-- Presentation is part of the immutable consent; preserve historical digests.
alter table shadowverse_private.publications add column presentation text not null default 'studio'
  check (presentation in ('studio','dramatic','gallery'));

create or replace function shadowverse_private.publication_summary(p shadowverse_private.publications)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'id',p.id,'title',p.title,'mode',p.mode,'thumbnail',p.thumbnail,'publishedAt',p.published_at,
    'authors',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot',pg_catalog.chr(64+a.slot),'name',a.name) order by a.slot)
      from shadowverse_private.publication_authors a where a.publication_id=p.id)) || case when p.story<>'' then pg_catalog.jsonb_build_object('story',p.story) else '{}'::jsonb end || case when p.presentation<>'studio' then pg_catalog.jsonb_build_object('presentation',p.presentation) else '{}'::jsonb end
$$;

create function public.shadowverse_publication_propose_presentation(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text,p_story text,p_presentation text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret);
  r shadowverse_private.rooms%rowtype; p shadowverse_private.publications%rowtype;
  t text:=pg_catalog.btrim(p_title); story_text text:=pg_catalog.btrim(coalesce(p_story,'')); digest bytea;
begin
  select * into r from shadowverse_private.rooms where id=p_room and host_id=actor for update;
  if not found then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  if t is null or pg_catalog.char_length(t) not between 1 and 80 or t~'[[:cntrl:]]' then
    raise exception 'invalid_publication_title' using errcode='22023';
  end if;
  if pg_catalog.char_length(story_text)>500 or pg_catalog.octet_length(story_text)>2000 or story_text~'[[:cntrl:]]' then
    raise exception 'invalid_publication_story' using errcode='22023';
  end if;
  if p_presentation is null or p_presentation not in ('studio','dramatic','gallery') then
    raise exception 'invalid_publication_presentation' using errcode='22023';
  end if;
  if p_artifact is null or p_thumbnail is null or pg_catalog.octet_length(p_artifact)>5000000 or pg_catalog.octet_length(p_thumbnail)>100000 then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  -- Bind all visible content, including title and thumbnail, to one immutable
  -- proposal. Retrying the exact same request after lost response is safe.
  digest:=pg_catalog.sha256(pg_catalog.convert_to(((case when story_text='' then pg_catalog.jsonb_build_array(t,r.mode,p_artifact,p_thumbnail) else pg_catalog.jsonb_build_array(t,r.mode,p_artifact,p_thumbnail,story_text) end) || case when p_presentation='studio' then '[]'::jsonb else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('presentation',p_presentation)) end)::text,'UTF8'));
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
  insert into shadowverse_private.publications(room_id,round,mode,title,artifact,thumbnail,digest,author_count,story,presentation)
    values(p_room,p_round,r.mode,t,p_artifact,p_thumbnail,digest,r.capacity,story_text,p_presentation) returning * into p;
  insert into shadowverse_private.publication_authors(publication_id,room_id,actor_id,slot,name)
    select p.id,p_room,m.actor_id,m.slot,m.name from shadowverse_private.members m where m.room_id=p_room;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

create or replace function public.shadowverse_publication_propose_story(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text,p_story text)
returns jsonb language sql volatile security definer set search_path='' as $$
  select public.shadowverse_publication_propose_presentation(p_room,p_secret,p_round,p_title,p_artifact,p_thumbnail,p_story,'studio')
$$;
revoke all on function public.shadowverse_publication_propose_presentation(uuid,text,integer,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_propose_presentation(uuid,text,integer,text,text,text,text,text) to anon,authenticated;
