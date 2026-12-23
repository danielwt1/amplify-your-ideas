-- Additive migration: historic proposals retain their exact digest.
alter table shadowverse_private.publications add column story text not null default ''
  check(pg_catalog.char_length(story)<=500 and pg_catalog.octet_length(story)<=2000 and story !~ '[[:cntrl:]]');

create or replace function shadowverse_private.publication_summary(p shadowverse_private.publications)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'id',p.id,'title',p.title,'mode',p.mode,'thumbnail',p.thumbnail,'publishedAt',p.published_at,
    'authors',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('slot',pg_catalog.chr(64+a.slot),'name',a.name) order by a.slot)
      from shadowverse_private.publication_authors a where a.publication_id=p.id)) || case when p.story<>'' then pg_catalog.jsonb_build_object('story',p.story) else '{}'::jsonb end
$$;

create function public.shadowverse_publication_propose_story(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text,p_story text)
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
  if p_artifact is null or p_thumbnail is null or pg_catalog.octet_length(p_artifact)>5000000 or pg_catalog.octet_length(p_thumbnail)>100000 then
    raise exception 'invalid_publication_artifact' using errcode='22023';
  end if;
  -- Bind all visible content, including title and thumbnail, to one immutable
  -- proposal. Retrying the exact same request after lost response is safe.
  digest:=pg_catalog.sha256(pg_catalog.convert_to((case when story_text='' then pg_catalog.jsonb_build_array(t,r.mode,p_artifact,p_thumbnail) else pg_catalog.jsonb_build_array(t,r.mode,p_artifact,p_thumbnail,story_text) end)::text,'UTF8'));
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
  insert into shadowverse_private.publications(room_id,round,mode,title,artifact,thumbnail,digest,author_count,story)
    values(p_room,p_round,r.mode,t,p_artifact,p_thumbnail,digest,r.capacity,story_text) returning * into p;
  insert into shadowverse_private.publication_authors(publication_id,room_id,actor_id,slot,name)
    select p.id,p_room,m.actor_id,m.slot,m.name from shadowverse_private.members m where m.room_id=p_room;
  return shadowverse_private.publication_private(p,actor,true);
end $$;

-- Legacy callers use the same implementation, with an empty story and the old digest.
create or replace function public.shadowverse_publication_propose(p_room uuid,p_secret text,p_round integer,p_title text,p_artifact text,p_thumbnail text)
returns jsonb language sql volatile security definer set search_path='' as $$
  select public.shadowverse_publication_propose_story(p_room,p_secret,p_round,p_title,p_artifact,p_thumbnail,'')
$$;

revoke all on function public.shadowverse_publication_propose_story(uuid,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_propose_story(uuid,text,integer,text,text,text,text) to anon,authenticated;

-- One reversible appreciation per authenticated account, artwork and UTC week.
-- Never expose voter identities; weekly exhibitions are derived from votes and
-- current publication visibility rather than persisted public snapshots.
create table shadowverse_private.publication_votes(
  publication_id uuid not null references shadowverse_private.publications(id) on delete cascade,
  account_id text not null references auth."user"(id) on delete cascade,
  week date not null,
  primary key(publication_id,account_id,week)
);
create index publication_votes_week on shadowverse_private.publication_votes(week,publication_id);
create index publication_votes_account on shadowverse_private.publication_votes(account_id);
alter table shadowverse_private.publication_votes enable row level security;
revoke all on shadowverse_private.publication_votes from public,anon,authenticated;

create function shadowverse_private.exhibition_week()
returns date language sql stable set search_path='' as $$
  select pg_catalog.date_trunc('week',pg_catalog.now() at time zone 'UTC')::date
$$;
revoke all on function shadowverse_private.exhibition_week() from public,anon,authenticated;

create function public.shadowverse_publication_vote_status(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare week_start date:=shadowverse_private.exhibition_week(); actor text:=auth.uid();
begin
  if not exists(select 1 from shadowverse_private.publications p where p.id=p_id and shadowverse_private.publication_public(p)) then return null; end if;
  return pg_catalog.jsonb_build_object('week',week_start,
    'votes',(select pg_catalog.count(*) from shadowverse_private.publication_votes v where v.publication_id=p_id and v.week=week_start),
    'signedIn',actor is not null and exists(select 1 from auth."user" u where u.id=actor),
    'voted',exists(select 1 from shadowverse_private.publication_votes v where v.publication_id=p_id and v.account_id=actor and v.week=week_start),
    'canVote',actor is not null and exists(select 1 from auth."user" u where u.id=actor)
      and not exists(select 1 from shadowverse_private.publication_authors a where a.publication_id=p_id and a.actor_id=actor));
end $$;

create function public.shadowverse_publication_vote(p_id uuid,p_vote boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=auth.uid(); week_start date:=shadowverse_private.exhibition_week(); p shadowverse_private.publications%rowtype;
begin
  if actor is null or not exists(select 1 from auth."user" u where u.id=actor) then raise exception 'vote_requires_account' using errcode='42501'; end if;
  if p_vote is null then raise exception 'invalid_vote' using errcode='22023'; end if;
  select * into p from shadowverse_private.publications where id=p_id for update;
  if not found or not shadowverse_private.publication_public(p) then raise exception 'publication_inaccessible' using errcode='42501'; end if;
  if exists(select 1 from shadowverse_private.publication_authors a where a.publication_id=p_id and a.actor_id=actor) then raise exception 'vote_own_artwork' using errcode='42501'; end if;
  if p_vote then
    insert into shadowverse_private.publication_votes(publication_id,account_id,week) values(p_id,actor,week_start) on conflict do nothing;
  else
    delete from shadowverse_private.publication_votes where publication_id=p_id and account_id=actor and week=week_start;
  end if;
  return public.shadowverse_publication_vote_status(p_id);
end $$;

create function public.shadowverse_publication_exhibition(p_previous boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare week_start date:=shadowverse_private.exhibition_week(); result jsonb;
begin
  if p_previous is null then raise exception 'invalid_exhibition' using errcode='22023'; end if;
  if p_previous then week_start:=week_start-7; end if;
  select coalesce(pg_catalog.jsonb_agg(shadowverse_private.publication_summary(p.artwork) || pg_catalog.jsonb_build_object('votes',p.vote_count)
    order by p.vote_count desc,(p.artwork).published_at desc,(p.artwork).id desc),'[]'::jsonb)
  into result from (
    select a as artwork,v.vote_count from shadowverse_private.publications a
    join (select publication_id,pg_catalog.count(*) vote_count from shadowverse_private.publication_votes
      where week=week_start group by publication_id) v on v.publication_id=a.id
    where shadowverse_private.publication_public(a)
    order by v.vote_count desc,a.published_at desc,a.id desc limit 12
  ) p;
  return pg_catalog.jsonb_build_object('week',week_start,'items',result);
end $$;

revoke all on function public.shadowverse_publication_vote_status(uuid),public.shadowverse_publication_vote(uuid,boolean),public.shadowverse_publication_exhibition(boolean) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_vote_status(uuid),public.shadowverse_publication_exhibition(boolean) to anon,authenticated;
grant execute on function public.shadowverse_publication_vote(uuid,boolean) to authenticated;
