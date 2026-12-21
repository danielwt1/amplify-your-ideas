-- Index the referencing column for the account deletion cascade.
create index members_actor_id_idx on shadowverse_private.members (actor_id);
