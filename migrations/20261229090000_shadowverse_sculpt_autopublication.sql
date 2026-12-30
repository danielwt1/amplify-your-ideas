-- Explicit per-round permission at delivery, never retroactively inferred.
create table shadowverse_private.sculpt_public_permission (
  room_id uuid not null, round integer not null check(round>0), actor_id text not null,
  primary key(room_id,round,actor_id),
  foreign key(room_id,actor_id) references shadowverse_private.members(room_id,actor_id) on delete cascade
);
alter table shadowverse_private.sculpt_public_permission enable row level security;
revoke all on shadowverse_private.sculpt_public_permission from public,anon,authenticated;
create function public.shadowverse_sculpt_submit_public(p_room uuid,p_secret text,p_round integer,p_project text,p_public boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); result jsonb; first_delivery boolean;
begin
  -- Serialize permission with submission; a retry cannot alter a sealed decision.
  perform 1 from shadowverse_private.rooms where id=p_room for update;
  first_delivery:=not exists(select 1 from shadowverse_private.sculpt_submissions where room_id=p_room and round=p_round and actor_id=actor);
  result:=public.shadowverse_sculpt_submit(p_room,p_secret,p_round,p_project);
  if first_delivery and p_public is true then
    insert into shadowverse_private.sculpt_public_permission(room_id,round,actor_id) values(p_room,p_round,actor);
  end if;
  return result;
end $$;
create function public.shadowverse_publication_finalize(p_room uuid,p_secret text,p_round integer,p_artifact text,p_thumbnail text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor text:=shadowverse_private.paint_actor(p_room,p_secret); p shadowverse_private.publications%rowtype;
begin
  -- Existing host, phase, geometry and immutable-proposal checks still apply.
  if not exists(select 1 from shadowverse_private.rooms where id=p_room and mode='sculpture') then
    raise exception 'publication_inaccessible' using errcode='42501';
  end if;
  perform public.shadowverse_publication_propose_presentation(p_room,p_secret,p_round,'Escultura colectiva · Ronda '||p_round,p_artifact,p_thumbnail,'','studio');
  select * into p from shadowverse_private.publications where room_id=p_room and round=p_round for update;
  update shadowverse_private.publication_authors a set approved=true where a.publication_id=p.id and
    (a.actor_id=actor or exists(select 1 from shadowverse_private.sculpt_public_permission c where c.room_id=p_room and c.round=p_round and c.actor_id=a.actor_id));
  if p.published_at is null and p.author_count=(select count(*) from shadowverse_private.publication_authors a where a.publication_id=p.id and a.approved) then
    update shadowverse_private.publications set published_at=pg_catalog.clock_timestamp() where id=p.id returning * into p;
  end if;
  return shadowverse_private.publication_private(p,actor,true);
end $$;
revoke all on function public.shadowverse_sculpt_submit_public(uuid,text,integer,text,boolean),public.shadowverse_publication_finalize(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.shadowverse_sculpt_submit_public(uuid,text,integer,text,boolean),public.shadowverse_publication_finalize(uuid,text,integer,text,text) to anon,authenticated;
