-- Authenticated artist's public works across rooms. Guest identity is
-- intentionally room-scoped; never link accounts by a display name.
create index publication_authors_account on shadowverse_private.publication_authors(actor_id,publication_id);
create function public.shadowverse_publication_collection(p_after uuid,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor text:=auth.uid(); cursor_at timestamptz; data jsonb;
begin
  if p_limit is null or p_limit not between 1 and 12 then raise exception 'invalid_publication_page' using errcode='22023'; end if;
  if actor is null or not exists(select 1 from auth."user" u where u.id=actor) then
    return pg_catalog.jsonb_build_object('signedIn',false,'items','[]'::jsonb,'next',null);
  end if;
  if p_after is not null then
    select p.published_at into cursor_at from shadowverse_private.publications p
      join shadowverse_private.publication_authors a on a.publication_id=p.id
      where p.id=p_after and a.actor_id=actor;
    if not found or cursor_at is null then raise exception 'invalid_publication_page' using errcode='22023'; end if;
  end if;
  select coalesce(pg_catalog.jsonb_agg(shadowverse_private.publication_summary(p) order by p.published_at desc,p.id desc),'[]'::jsonb) into data
    from (select p.* from shadowverse_private.publications p join shadowverse_private.publication_authors a on a.publication_id=p.id
      where a.actor_id=actor and shadowverse_private.publication_public(p)
      and (p_after is null or (p.published_at,p.id)<(cursor_at,p_after))
      order by p.published_at desc,p.id desc limit p_limit+1) p;
  return pg_catalog.jsonb_build_object('signedIn',true,'items',case when pg_catalog.jsonb_array_length(data)>p_limit then data-p_limit else data end,
    'next',case when pg_catalog.jsonb_array_length(data)>p_limit then data->(p_limit-1)->>'id' else null end);
end $$;
revoke all on function public.shadowverse_publication_collection(uuid,integer) from public,anon,authenticated;
grant execute on function public.shadowverse_publication_collection(uuid,integer) to anon,authenticated;
