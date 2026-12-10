-- BriefReady database schema.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: it only creates what is missing and replaces policies/triggers.
--
-- Security model (ported from the earlier Firestore rules):
--   * Only signed-in users can touch briefs, and only their own (Row Level Security).
--   * owner_id, created_at, request_text and initial_readiness_score can't change after insert.
--   * created_at / updated_at are always set by the database, never by the client.
--   * Text lengths, scores and array sizes are bounded.

create table if not exists public.briefs (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title                   text not null check (char_length(title) between 1 and 160),
  request_text            text not null check (char_length(request_text) between 1 and 12000),
  initial_readiness_score smallint not null check (initial_readiness_score between 0 and 100),
  readiness_score         smallint not null check (readiness_score between 0 and 100),
  has_edits               boolean not null default false,
  points                  jsonb not null default '[]'::jsonb
                            check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) <= 60),
  questions               jsonb not null default '[]'::jsonb
                            check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 40),
  checklist               jsonb not null default '[]'::jsonb
                            check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 60),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists briefs_owner_updated_idx on public.briefs (owner_id, updated_at desc);

-- Server-controlled timestamps and immutable fields ---------------------------

create or replace function public.briefs_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    if new.owner_id is distinct from old.owner_id
       or new.created_at is distinct from old.created_at
       or new.request_text is distinct from old.request_text
       or new.initial_readiness_score is distinct from old.initial_readiness_score then
      raise exception 'owner_id, created_at, request_text and initial_readiness_score cannot be changed';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists briefs_before_write on public.briefs;
create trigger briefs_before_write
  before insert or update on public.briefs
  for each row execute function public.briefs_before_write();

-- Row Level Security ----------------------------------------------------------

alter table public.briefs enable row level security;

revoke all on public.briefs from anon;
grant select, insert, update, delete on public.briefs to authenticated;

drop policy if exists "Owners can read their briefs" on public.briefs;
create policy "Owners can read their briefs" on public.briefs
  for select to authenticated using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can create their briefs" on public.briefs;
create policy "Owners can create their briefs" on public.briefs
  for insert to authenticated with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners can update their briefs" on public.briefs;
create policy "Owners can update their briefs" on public.briefs
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Owners can delete their briefs" on public.briefs;
create policy "Owners can delete their briefs" on public.briefs
  for delete to authenticated using ((select auth.uid()) = owner_id);
